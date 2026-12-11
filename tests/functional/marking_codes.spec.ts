import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import User from '#models/user'
import { UserRole } from '#types/enums'

const pdfAvailable = existsSync(chromium.executablePath())

test.group('Marking code write flow', (group) => {
  let procurement: User
  let staff: User
  let batchId: string
  let batchNumber: string
  let productId: string
  let supplierAId: string
  let supplierBId: string
  let purchaseA1Id: string
  let purchaseA2Id: string
  let purchaseBId: string
  let purchaseA1Number: string
  let detailA1Id: string
  let detailA2Id: string
  let detailA3Id: string
  let detailB1Id: string
  let createdSupplierId: string | null = null
  const markingCodeIds: string[] = []

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    procurement = await User.create({
      username: `mc-proc-${suffix}`,
      password,
      fullName: 'Marking Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `mc-staff-${suffix}`,
      password,
      fullName: 'Marking Staff',
      role: UserRole.main_warehouse_staff,
    })

    const batch = await db.from('purchase_batches').select('id', 'batch_number').firstOrFail()
    const product = await db.from('products').select('id').firstOrFail()
    const suppliers = await db.from('suppliers').select('id').limit(2)

    batchId = batch.id
    batchNumber = batch.batch_number
    productId = product.id
    supplierAId = suppliers[0].id

    if (suppliers[1]) {
      supplierBId = suppliers[1].id
    } else {
      supplierBId = crypto.randomUUID()
      createdSupplierId = supplierBId
      await db.table('suppliers').insert({
        id: supplierBId,
        name: `Marking Supplier ${suffix}`,
        code: `MC-SUP-${suffix}`,
        currency: 'IDR',
      })
    }

    const createSupplierPurchase = async (supplierId: string, label: string) => {
      const id = crypto.randomUUID()
      await db.table('supplier_purchases').insert({
        id,
        internal_number: `TEST-MC-${label}-${suffix}`,
        purchase_type: 'local',
        purchase_batch_id: batchId,
        supplier_id: supplierId,
        supplier_invoice_number: `INV-${label}-${suffix}`,
        currency: 'IDR',
        status: 'finalized',
        workflow_status: 'finalized',
        input_method: 'simple',
        total_amount: 0,
        total_paid: 0,
      })
      return id
    }

    const createDetail = async (
      supplierPurchaseId: string,
      supplierId: string,
      line: number,
      qty: number,
      totalCbm: string
    ) => {
      const id = crypto.randomUUID()
      await db.table('purchase_details').insert({
        id,
        purchase_id: batchId,
        supplier_purchase_id: supplierPurchaseId,
        product_id: productId,
        qty,
        supplier_id: supplierId,
        cbm_per_unit: '0.001000',
        total_cbm: totalCbm,
        purchase_detail_number: line,
        code: `TEST-MC-${line}-${suffix}`,
      })
      return id
    }

    purchaseA1Id = await createSupplierPurchase(supplierAId, 'A1')
    purchaseA1Number = `TEST-MC-A1-${suffix}`
    purchaseA2Id = await createSupplierPurchase(supplierAId, 'A2')
    purchaseBId = await createSupplierPurchase(supplierBId, 'B1')

    detailA1Id = await createDetail(purchaseA1Id, supplierAId, 1, 10, '0.010000')
    detailA2Id = await createDetail(purchaseA1Id, supplierAId, 2, 5, '0.005000')
    detailA3Id = await createDetail(purchaseA2Id, supplierAId, 3, 2, '0.002000')
    detailB1Id = await createDetail(purchaseBId, supplierBId, 4, 1, '0.001000')
  })

  group.teardown(async () => {
    if (markingCodeIds.length > 0) {
      await db.from('purchase_audit_events').whereIn('resource_id', markingCodeIds).delete()
      await db.from('marking_codes').whereIn('id', markingCodeIds).delete()
    }

    const purchaseIds = [purchaseA1Id, purchaseA2Id, purchaseBId].filter(Boolean)
    if (purchaseIds.length > 0) {
      await db.from('purchase_audit_events').whereIn('resource_id', purchaseIds).delete()
      await db.from('purchase_details').whereIn('supplier_purchase_id', purchaseIds).delete()
      await db.from('supplier_purchases').whereIn('id', purchaseIds).delete()
    }

    if (createdSupplierId) {
      await db.from('suppliers').where('id', createdSupplierId).delete()
    }

    await db.from('users').whereIn('id', [procurement.id, staff.id]).delete()
  })

  test('creates a marking code with detail snapshots and an audit event', async ({
    client,
    assert,
  }) => {
    const response = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        cartonQty: 2,
        purchaseDetailIds: [detailA1Id, detailA2Id],
      })

    response.assertStatus(201)
    const body = response.body()
    markingCodeIds.push(body.id)

    assert.match(
      body.code,
      new RegExp(`^GZ/${batchNumber.replaceAll('/', '-')}/LUMINA/\\d{8}/SEA/\\d{3}$`)
    )
    assert.equal(Number(body.cartonQty), 2)
    assert.equal(Number(body.totalCbm), 0.015)
    assert.lengthOf(body.details, 2)
    assert.deepEqual(
      body.details.map((detail: { lineNo: number }) => detail.lineNo),
      [1, 2]
    )

    const audit = await db
      .from('purchase_audit_events')
      .where({ resource_id: body.id, action: 'marking_code.created' })
      .first()
    assert.isNotNull(audit)
  })

  test('rejects a selection that mixes suppliers', async ({ client, assert }) => {
    const before = await db.from('marking_codes').count('* as total').firstOrFail()

    const response = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id, detailB1Id],
      })

    response.assertStatus(422)
    assert.include(response.body().error, 'supplier yang sama')

    const after = await db.from('marking_codes').count('* as total').firstOrFail()
    assert.equal(Number(after.total), Number(before.total))
  })

  test('rejects a selection that mixes supplier purchases', async ({ client, assert }) => {
    const response = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id, detailA3Id],
      })

    response.assertStatus(422)
    assert.include(response.body().error, 'satu pembelian')
  })

  test('rejects an unknown purchase detail', async ({ client, assert }) => {
    const response = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [crypto.randomUUID()],
      })

    response.assertStatus(422)
    assert.include(response.body().error, 'tidak ditemukan')
  })

  test('requires marking code management permission', async ({ client }) => {
    const response = await client
      .post('/api/marking-codes')
      .loginAs(staff)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id],
      })

    response.assertStatus(403)
  })

  test('allocates distinct running numbers for concurrent creates', async ({ client, assert }) => {
    const payload = {
      cityCode: 'YW',
      shipmentMethod: 'AIR',
      purchaseDetailIds: [detailA1Id, detailA2Id],
    }

    const [first, second] = await Promise.all([
      client.post('/api/marking-codes').loginAs(procurement).withCsrfToken().json(payload),
      client.post('/api/marking-codes').loginAs(procurement).withCsrfToken().json(payload),
    ])

    first.assertStatus(201)
    second.assertStatus(201)
    markingCodeIds.push(first.body().id, second.body().id)
    assert.notEqual(first.body().code, second.body().code)
  })

  test('lists purchase options for the generator', async ({ client, assert }) => {
    const response = await client
      .get('/api/marking-codes/purchase-options')
      .qs({ search: purchaseA1Number })
      .loginAs(procurement)

    response.assertStatus(200)
    const option = response.body().find((row: { id: string }) => row.id === purchaseA1Id)
    assert.isDefined(option)
    assert.equal(option.batch.batchNumber, batchNumber)
    assert.isString(option.supplier.name)
    assert.isString(option.createdAt)
  })

  test('lists only the details of the selected supplier purchase', async ({ client, assert }) => {
    const response = await client
      .get(`/api/marking-codes/purchase-options/${purchaseA1Id}/details`)
      .loginAs(procurement)

    response.assertStatus(200)
    assert.lengthOf(response.body(), 2)
    assert.deepEqual(
      response
        .body()
        .map((detail: { id: string }) => detail.id)
        .sort(),
      [detailA1Id, detailA2Id].sort()
    )
    for (const detail of response.body()) {
      assert.isString(detail.product.name)
    }
  })

  test('requires permission for purchase options and details', async ({ client }) => {
    const options = await client.get('/api/marking-codes/purchase-options').loginAs(staff)
    options.assertStatus(403)

    const details = await client
      .get(`/api/marking-codes/purchase-options/${purchaseA1Id}/details`)
      .loginAs(staff)
    details.assertStatus(403)
  })

  test('deletes a marking code, its details, and records an audit event', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id],
      })
    created.assertStatus(201)
    const id = created.body().id
    markingCodeIds.push(id)

    const response = await client
      .delete(`/api/marking-codes/${id}`)
      .withCsrfToken()
      .loginAs(procurement)
    response.assertStatus(204)

    const header = await db.from('marking_codes').where('id', id).first()
    const details = await db.from('marking_code_details').where('marking_code_id', id).select('id')
    assert.isNull(header)
    assert.lengthOf(details, 0)

    const audit = await db
      .from('purchase_audit_events')
      .where({ resource_id: id, action: 'marking_code.deleted' })
      .first()
    assert.isNotNull(audit)
  })

  test('returns 404 when deleting a marking code twice', async ({ client }) => {
    const created = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id],
      })
    created.assertStatus(201)
    const id = created.body().id
    markingCodeIds.push(id)

    const first = await client
      .delete(`/api/marking-codes/${id}`)
      .withCsrfToken()
      .loginAs(procurement)
    first.assertStatus(204)

    const second = await client
      .delete(`/api/marking-codes/${id}`)
      .withCsrfToken()
      .loginAs(procurement)
    second.assertStatus(404)
  })

  test('requires permission to delete a marking code', async ({ client }) => {
    const created = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id],
      })
    created.assertStatus(201)
    const id = created.body().id
    markingCodeIds.push(id)

    const response = await client.delete(`/api/marking-codes/${id}`).withCsrfToken().loginAs(staff)
    response.assertStatus(403)

    const header = await db.from('marking_codes').where('id', id).first()
    if (header) {
      await db.from('marking_codes').where('id', id).delete()
    }
  })

  test('downloads a marking code as a PDF and increments the counter', async ({
    client,
    assert,
  }) => {
    if (!pdfAvailable) {
      return
    }

    const created = await client
      .post('/api/marking-codes')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        cityCode: 'GZ',
        shipmentMethod: 'SEA',
        purchaseDetailIds: [detailA1Id, detailA2Id],
      })
    created.assertStatus(201)
    const id = created.body().id
    markingCodeIds.push(id)

    const response = await client.get(`/api/marking-codes/${id}/download`).loginAs(procurement)
    response.assertStatus(200)
    assert.include(response.header('content-type'), 'application/pdf')
    const pdf = response.body()
    assert.isTrue(Buffer.isBuffer(pdf))
    assert.isAbove(pdf.length, 1000)

    const stored = await db.from('marking_codes').where('id', id).firstOrFail()
    assert.equal(Number(stored.download_count), 1)
  })
})
