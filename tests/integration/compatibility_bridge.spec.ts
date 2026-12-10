import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'

async function fixtureIds() {
  const [product, supplier, warehouse, division, user] = await Promise.all([
    db.from('products').select('id').firstOrFail(),
    db.from('suppliers').select('id').firstOrFail(),
    db.from('warehouses').select('id').firstOrFail(),
    db.from('divisions').select('id').firstOrFail(),
    db.from('users').select('id').firstOrFail(),
  ])

  return {
    productId: product.id as string,
    supplierId: supplier.id as string,
    warehouseId: warehouse.id as string,
    divisionId: division.id as string,
    userId: user.id as string,
  }
}

test.group('Compatibility bridge', (group) => {
  group.each.teardown(async () => {
    await db.rawQuery(`DELETE FROM marking_codes WHERE code LIKE 'TEST-BRIDGE-%'`)
    await db.rawQuery(`DELETE FROM supplier_purchases WHERE internal_number LIKE 'TEST-BRIDGE-%'`)
    await db.rawQuery(`DELETE FROM purchases WHERE purchase_number LIKE 'TEST-BRIDGE-%'`)
    await db.rawQuery(`DELETE FROM purchase_batches WHERE batch_number LIKE 'TEST-BRIDGE-%'`)
  })

  test('a new batch mirrors its purchases row and the detail resolves through both FKs', async ({
    assert,
  }) => {
    const ids = await fixtureIds()
    const batchId = crypto.randomUUID()
    const supplierPurchaseId = crypto.randomUUID()
    const detailId = crypto.randomUUID()
    const suffix = batchId.slice(0, 8)

    await db.transaction(async (trx) => {
      await trx.table('purchase_batches').insert({
        id: batchId,
        batch_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
        target_cbm: 0,
        grand_total_cbm: 0,
      })

      await trx.table('purchases').insert({
        id: batchId,
        purchase_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
        batch_number: `TEST-BRIDGE-${suffix}`,
        target_cbm: 0,
        grand_total_cbm: 0,
      })

      await trx.table('supplier_purchases').insert({
        id: supplierPurchaseId,
        internal_number: `TEST-BRIDGE-SP-${suffix}`,
        purchase_type: 'local',
        purchase_batch_id: batchId,
        supplier_id: ids.supplierId,
        currency: 'IDR',
        status: 'draft',
        workflow_status: 'draft',
        total_amount: 0,
        total_paid: 0,
        input_method: 'simple',
      })

      await trx.table('purchase_details').insert({
        id: detailId,
        purchase_id: batchId,
        supplier_purchase_id: supplierPurchaseId,
        product_id: ids.productId,
        qty: 10,
        supplier_id: ids.supplierId,
        currency: 'IDR',
        price_per_unit: 1000,
        total_unit_price: 10000,
        total_price: 10000,
        target_warehouse_id: ids.warehouseId,
        target_division_id: ids.divisionId,
        cbm_per_unit: 0.01,
        total_cbm: 0.1,
        purchase_detail_number: 1,
      })

      const joined = await trx
        .from('purchase_details as pd')
        .join('purchases as p', 'p.id', 'pd.purchase_id')
        .join('supplier_purchases as sp', 'sp.id', 'pd.supplier_purchase_id')
        .join('purchase_batches as pb', 'pb.id', 'sp.purchase_batch_id')
        .where('pd.id', detailId)
        .select('p.id as purchase_id', 'pb.id as batch_id', 'sp.id as supplier_purchase_id')
        .firstOrFail()

      assert.equal(joined.purchase_id, batchId)
      assert.equal(joined.batch_id, batchId)
      assert.equal(joined.supplier_purchase_id, supplierPurchaseId)
    })
  })

  test('a marking code resolves to its purchase detail through the compatibility purchase id', async ({
    assert,
  }) => {
    const ids = await fixtureIds()
    const batchId = crypto.randomUUID()
    const supplierPurchaseId = crypto.randomUUID()
    const detailId = crypto.randomUUID()
    const markingCodeId = crypto.randomUUID()
    const suffix = batchId.slice(0, 8)

    await db.transaction(async (trx) => {
      await trx.table('purchase_batches').insert({
        id: batchId,
        batch_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
      })
      await trx.table('purchases').insert({
        id: batchId,
        purchase_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
        batch_number: `TEST-BRIDGE-${suffix}`,
      })
      await trx.table('supplier_purchases').insert({
        id: supplierPurchaseId,
        internal_number: `TEST-BRIDGE-SP-${suffix}`,
        purchase_type: 'local',
        purchase_batch_id: batchId,
        supplier_id: ids.supplierId,
      })
      await trx.table('purchase_details').insert({
        id: detailId,
        purchase_id: batchId,
        supplier_purchase_id: supplierPurchaseId,
        product_id: ids.productId,
        qty: 1,
        supplier_id: ids.supplierId,
      })
      await trx.table('marking_codes').insert({
        id: markingCodeId,
        code: `TEST-BRIDGE-MC-${suffix}`,
        purchase_id: batchId,
        supplier_id: ids.supplierId,
        prefix: 'TEST',
        segment_1: 'BRIDGE',
        shipment_method: 'sea',
        supplier_code: 'TEST',
        running_number: 1,
        purchase_date: '2099-01-01',
        created_by: ids.userId,
      })
      await trx.table('marking_code_details').insert({
        marking_code_id: markingCodeId,
        purchase_detail_id: detailId,
        line_no: 1,
        qty: 1,
        product_id: ids.productId,
        supplier_id: ids.supplierId,
      })

      const resolved = await trx
        .from('marking_codes as mc')
        .join('marking_code_details as mcd', 'mcd.marking_code_id', 'mc.id')
        .join('purchase_details as pd', 'pd.id', 'mcd.purchase_detail_id')
        .where('mc.code', `TEST-BRIDGE-MC-${suffix}`)
        .select('pd.id as purchase_detail_id', 'pd.purchase_id as compatibility_purchase_id')
        .firstOrFail()

      assert.equal(resolved.purchase_detail_id, detailId)
      assert.equal(resolved.compatibility_purchase_id, batchId)
    })
  })

  test('the database rejects a second compatibility row for the same batch id', async ({
    assert,
  }) => {
    const batchId = crypto.randomUUID()
    const suffix = batchId.slice(0, 8)

    await db.transaction(async (trx) => {
      await trx.table('purchase_batches').insert({
        id: batchId,
        batch_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
      })
      await trx.table('purchases').insert({
        id: batchId,
        purchase_number: `TEST-BRIDGE-${suffix}`,
        purchase_type: 'local',
        batch_number: `TEST-BRIDGE-${suffix}`,
      })

      await assert.rejects(() =>
        trx.table('purchases').insert({
          id: batchId,
          purchase_number: `TEST-BRIDGE-DUP-${suffix}`,
          purchase_type: 'local',
          batch_number: `TEST-BRIDGE-DUP-${suffix}`,
        })
      )
    })
  })
})
