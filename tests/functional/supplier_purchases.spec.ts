import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { SupplierPurchaseStatus, UserRole } from '#types/enums'

test.group('Supplier purchase draft and finalization', (group) => {
  let procurementUser: User
  let staffUser: User
  let batchId: string
  let supplierId: string
  let productId: string
  let warehouseId: string
  let divisionId: string
  const purchaseIds: string[] = []
  const batchIds: string[] = []
  let componentId: string | null = null

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    procurementUser = await User.create({
      username: `sp-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })
    staffUser = await User.create({
      username: `sp-staff-${suffix}`,
      password,
      fullName: 'Main Staff',
      role: UserRole.main_warehouse_staff,
    })

    const batch = await db.from('purchase_batches').select('id').firstOrFail()
    const supplier = await db.from('suppliers').select('id').firstOrFail()
    const product = await db
      .from('products')
      .whereNotNull('code')
      .whereNotNull('category_id')
      .select('id')
      .firstOrFail()
    const warehouse = await db.from('warehouses').whereNotNull('code').select('id').firstOrFail()
    const division = await db.from('divisions').whereNotNull('code').select('id').firstOrFail()

    batchId = batch.id
    supplierId = supplier.id
    productId = product.id
    warehouseId = warehouse.id
    divisionId = division.id

    const component = await db
      .table('product_components')
      .insert({
        id: crypto.randomUUID(),
        product_id: productId,
        code: `CMP-TEST-${suffix}`,
        name: 'Test Component',
        quantity_per_unit: 2,
      })
      .returning('id')
    componentId = component[0].id
  })

  group.teardown(async () => {
    const details = await db
      .from('purchase_details')
      .whereIn('supplier_purchase_id', purchaseIds)
      .select('id')

    if (details.length > 0) {
      await db
        .from('purchase_detail_components')
        .whereIn(
          'purchase_detail_id',
          details.map((detail) => detail.id)
        )
        .delete()
      await db
        .from('purchase_details')
        .whereIn(
          'id',
          details.map((detail) => detail.id)
        )
        .delete()
    }

    await db.from('purchase_audit_events').whereIn('resource_id', purchaseIds).delete()
    await db.from('supplier_purchase_items').whereIn('supplier_purchase_id', purchaseIds).delete()
    await db.from('supplier_purchases').whereIn('id', purchaseIds).delete()

    if (batchIds.length > 0) {
      await db.from('purchases').whereIn('id', batchIds).delete()
      await db.from('purchase_batches').whereIn('id', batchIds).delete()
    }

    if (componentId) {
      await db.from('product_components').where('id', componentId).delete()
    }

    await db.from('users').whereIn('id', [procurementUser.id, staffUser.id]).delete()
  })

  async function createPurchase(client: any, options?: { invoice?: string; invoiceDate?: string }) {
    const response = await client
      .post('/api/supplier-purchases')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        purchaseBatchId: batchId,
        supplierId,
        supplierInvoiceNumber: options?.invoice ?? `INV-${crypto.randomUUID().slice(0, 8)}`,
        invoiceDate: options?.invoiceDate,
        currency: 'IDR',
        exchangeRate: 1,
        notes: 'Test purchase',
      })

    response.assertStatus(201)
    purchaseIds.push(response.body().id)
    return response.body()
  }

  async function addItem(client: any, purchaseId: string) {
    const response = await client
      .post(`/api/supplier-purchases/${purchaseId}/items`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        productId,
        qty: 5,
        pricePerUnit: 10_000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
      })

    response.assertStatus(201)
    return response.body()
  }

  test('draft purchase stores items outside purchase_details', async ({ client, assert }) => {
    const purchase = await createPurchase(client)
    await addItem(client, purchase.id)

    const details = await db.from('purchase_details').where('supplier_purchase_id', purchase.id)
    assert.lengthOf(details, 0)

    const items = await db
      .from('supplier_purchase_items')
      .where('supplier_purchase_id', purchase.id)
    assert.lengthOf(items, 1)
    assert.equal(items[0].qty, 5)
  })

  test('draft purchase stores the supplier invoice date', async ({ client, assert }) => {
    const purchase = await createPurchase(client, { invoiceDate: '2026-12-01' })

    assert.equal(purchase.invoiceDate, '2026-12-01')

    const stored = await db.from('supplier_purchases').where('id', purchase.id).firstOrFail()
    assert.equal(new Date(stored.invoice_date).toISOString().slice(0, 10), '2026-12-01')
  })

  test('finalization creates compatible details, snapshot, and totals', async ({
    client,
    assert,
  }) => {
    const purchase = await createPurchase(client)
    await addItem(client, purchase.id)

    const response = await client
      .post(`/api/supplier-purchases/${purchase.id}/finalize`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    response.assertStatus(200)
    assert.equal(response.body().status, SupplierPurchaseStatus.finalized)
    assert.equal(response.body().workflowStatus, 'finalized')

    const detail = await db
      .from('purchase_details')
      .where('supplier_purchase_id', purchase.id)
      .firstOrFail()

    assert.equal(detail.purchase_id, batchId)
    assert.equal(detail.supplier_purchase_id, purchase.id)
    assert.equal(detail.qty, 5)
    assert.equal(detail.target_warehouse_id, warehouseId)
    assert.equal(detail.target_division_id, divisionId)
    const product = await db.from('products').where('id', productId).firstOrFail()
    const warehouse = await db.from('warehouses').where('id', warehouseId).firstOrFail()
    const division = await db.from('divisions').where('id', divisionId).firstOrFail()

    assert.include(detail.code, product.code)
    assert.include(detail.code, warehouse.code)
    assert.include(detail.code, division.code)
    const batch = await db.from('purchase_batches').where('id', batchId).firstOrFail()

    assert.include(detail.code, batch.batch_number)
    assert.include(detail.code, '/1/')

    const snapshot = await db
      .from('purchase_detail_components')
      .where('purchase_detail_id', detail.id)
    assert.lengthOf(snapshot, 1)
    assert.equal(Number(snapshot[0].expected_qty), 10)

    const storedPurchase = await db
      .from('supplier_purchases')
      .where('id', purchase.id)
      .firstOrFail()
    assert.equal(Number(storedPurchase.total_amount), 50_000)

    const compatibility = await db.from('purchases').where('id', batchId).firstOrFail()
    assert.equal(Number(batch.grand_total_cbm), Number(compatibility.grand_total_cbm))
  })

  test('finalization twice is rejected without duplicating details', async ({ client, assert }) => {
    const purchase = await createPurchase(client)
    await addItem(client, purchase.id)

    await client
      .post(`/api/supplier-purchases/${purchase.id}/finalize`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    const second = await client
      .post(`/api/supplier-purchases/${purchase.id}/finalize`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    second.assertStatus(409)

    const details = await db.from('purchase_details').where('supplier_purchase_id', purchase.id)
    assert.lengthOf(details, 1)
  })

  test('finalization without a supplier invoice number succeeds', async ({ client, assert }) => {
    const purchase = await createPurchase(client, { invoice: '' })
    await addItem(client, purchase.id)

    const response = await client
      .post(`/api/supplier-purchases/${purchase.id}/finalize`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    response.assertStatus(200)
    assert.equal(response.body().status, 'finalized')
    assert.isNull(response.body().supplierInvoiceNumber)
  })

  test('finalized purchase invoice and notes can be completed later', async ({
    client,
    assert,
  }) => {
    const purchase = await createPurchase(client, { invoice: '' })
    await addItem(client, purchase.id)

    await client
      .post(`/api/supplier-purchases/${purchase.id}/finalize`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    const response = await client
      .put(`/api/supplier-purchases/${purchase.id}/info`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        supplierInvoiceNumber: 'INV-LATE-001',
        invoiceDate: '2026-12-20',
        dueDate: '2026-12-31',
        notes: 'Dilengkapi di website',
      })

    response.assertStatus(200)
    assert.equal(response.body().supplierInvoiceNumber, 'INV-LATE-001')
    assert.equal(response.body().invoiceDate, '2026-12-20')
    assert.equal(response.body().dueDate, '2026-12-31')
    assert.equal(response.body().additionalNote, 'Dilengkapi di website')
  })

  test('an item without destination is rejected', async ({ client }) => {
    const purchase = await createPurchase(client)

    const response = await client
      .post(`/api/supplier-purchases/${purchase.id}/items`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        productId,
        qty: 1,
        pricePerUnit: 1000,
      })

    response.assertStatus(422)
  })

  test('main warehouse staff cannot create a supplier purchase', async ({ client }) => {
    const response = await client
      .post('/api/supplier-purchases')
      .loginAs(staffUser)
      .withCsrfToken()
      .json({
        purchaseBatchId: batchId,
        supplierId,
        currency: 'IDR',
      })

    response.assertStatus(403)
  })
})
