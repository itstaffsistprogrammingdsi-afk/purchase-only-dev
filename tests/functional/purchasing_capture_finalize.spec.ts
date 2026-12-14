import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Field capture finalization', (group) => {
  let procurement: User
  let superadmin: User
  let productId: string
  let categoryId: string
  let unitId: string
  let warehouseId: string
  let divisionId: string
  let batchId: string
  let supplierId: string
  let purchaseId: string
  let visitId: string
  const visitIds: string[] = []
  const purchaseIds: string[] = []
  const batchIds: string[] = []
  const supplierIds: string[] = []
  const requestIds: string[] = []
  const productIds: string[] = []
  const suffix = crypto.randomUUID().slice(0, 8)

  group.setup(async () => {
    procurement = await User.create({
      username: `finalize-proc-${suffix}`,
      password: 'local-test-password',
      fullName: 'Finalize Procurement',
      role: UserRole.procurement,
    })
    superadmin = await User.create({
      username: `finalize-admin-${suffix}`,
      password: 'local-test-password',
      fullName: 'Finalize Admin',
      role: UserRole.superadmin,
    })

    const [product, category, unit, warehouse, division] = await Promise.all([
      db.from('products').select('id').firstOrFail(),
      db.from('product_categories').select('id').whereNotNull('code').firstOrFail(),
      db.from('product_units').select('id').firstOrFail(),
      db.from('warehouses').select('id').whereNotNull('code').firstOrFail(),
      db.from('divisions').select('id').whereNotNull('code').firstOrFail(),
    ])
    productId = product.id
    categoryId = category.id
    unitId = unit.id
    warehouseId = warehouse.id
    divisionId = division.id
  })

  group.teardown(async () => {
    if (visitIds.length > 0) {
      await db.from('purchase_capture_links').whereIn('visit_id', visitIds).delete()
      await db.from('purchasing_capture_visits').whereIn('id', visitIds).delete()
    }
    if (purchaseIds.length > 0) {
      await db.from('purchase_details').whereIn('supplier_purchase_id', purchaseIds).delete()
      await db.from('supplier_purchase_items').whereIn('supplier_purchase_id', purchaseIds).delete()
      await db.from('supplier_purchases').whereIn('id', purchaseIds).delete()
    }
    if (batchIds.length > 0) {
      await db.from('purchases').whereIn('id', batchIds).delete()
      await db.from('purchase_batches').whereIn('id', batchIds).delete()
    }
    if (supplierIds.length > 0) {
      await db.from('suppliers').whereIn('id', supplierIds).delete()
    }
    if (requestIds.length > 0) {
      await db.from('purchase_master_data_requests').whereIn('id', requestIds).delete()
    }
    if (productIds.length > 0) {
      await db.from('products').whereIn('id', productIds).delete()
    }
    await db.from('users').whereIn('id', [procurement.id, superadmin.id]).delete()
  })

  test('finalizes an existing product into a supplier purchase and detail', async ({
    client,
    assert,
  }) => {
    visitId = crypto.randomUUID()
    visitIds.push(visitId)
    const batchNumber = `FINAL-TEST-${suffix}`
    const supplierName = `Toko Final ${suffix}`

    const visit = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Final Test ${suffix}`,
        batchNumber,
        purchaseType: 'local',
        countries: [],
        supplierName,
        supplierInvoiceNumber: `INV-${suffix}`,
        currency: 'IDR',
        warehouseId,
        divisionId,
        version: 1,
      })
    visit.assertStatus(200)

    const itemId = crypto.randomUUID()
    const item = await client
      .put(`/api/purchasing/capture/items/${itemId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        visitId,
        productId,
        name: 'Item finalisasi',
        qty: 2,
        pricePerUnit: 1000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        diameterMm: 10,
        version: 1,
      })
    item.assertStatus(200)

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${visitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })

    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'finalized')
    purchaseId = submitted.body().supplierPurchaseId
    batchId = submitted.body().purchaseBatchId
    supplierId = submitted.body().supplierId
    purchaseIds.push(purchaseId)
    batchIds.push(batchId)
    supplierIds.push(supplierId)
    assert.isString(purchaseId)
    assert.isString(batchId)
    assert.isString(supplierId)

    const link = await db.from('purchase_capture_links').where('visit_id', visitId).firstOrFail()
    assert.equal(link.status, 'finalized')

    const purchase = await db.from('supplier_purchases').where('id', purchaseId).firstOrFail()
    assert.equal(purchase.status, 'finalized')
    assert.equal(purchase.workflow_status, 'finalized')
    assert.equal(purchase.input_method, 'offline_capture')

    const details = await db.from('purchase_details').where('supplier_purchase_id', purchaseId)
    assert.lengthOf(details, 1)
    assert.include(details[0].code, batchNumber)

    const captureItem = await db.from('purchasing_capture_items').where('id', itemId).firstOrFail()
    assert.equal(captureItem.purchase_detail_id, details[0].id)
  })

  test('holds a new product for review and finalizes after the product is created', async ({
    client,
    assert,
  }) => {
    const secondVisitId = crypto.randomUUID()
    visitIds.push(secondVisitId)
    const productRef = crypto.randomUUID()
    const productName = `Produk Review ${suffix}`
    const batchNumber = `REVIEW-TEST-${suffix}`

    const visit = await client
      .put(`/api/purchasing/capture/visits/${secondVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Review Test ${suffix}`,
        batchNumber,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Review ${suffix}`,
        supplierInvoiceNumber: `INV-REV-${suffix}`,
        currency: 'IDR',
        warehouseId,
        divisionId,
        version: 1,
      })
    visit.assertStatus(200)

    const itemId = crypto.randomUUID()
    await client
      .put(`/api/purchasing/capture/items/${itemId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        visitId: secondVisitId,
        productRef,
        name: productName,
        categoryId,
        unit: 'Pcs',
        qty: 1,
        pricePerUnit: 5000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        diameterMm: 30,
        version: 1,
      })

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${secondVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })

    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'pending_review')
    const requestId = submitted.body().blockers[0].requestId
    requestIds.push(requestId)
    assert.isString(requestId)

    const request = await db
      .from('purchase_master_data_requests')
      .where('id', requestId)
      .firstOrFail()
    assert.equal(request.source, 'offline_capture')
    assert.equal(request.status, 'submitted')

    const created = await client
      .post(`/api/master-data-requests/${requestId}/create-product`)
      .loginAs(superadmin)
      .withCsrfToken()
      .json({
        code: `REV-${suffix}`,
        categoryId,
        unitId,
      })
    created.assertStatus(201)
    productIds.push(created.body().product.id)

    const link = await db
      .from('purchase_capture_links')
      .where('visit_id', secondVisitId)
      .firstOrFail()
    assert.equal(link.status, 'finalized')
    purchaseIds.push(link.supplier_purchase_id)
    batchIds.push(link.purchase_batch_id)
    supplierIds.push(link.supplier_id)

    const details = await db
      .from('purchase_details')
      .where('supplier_purchase_id', link.supplier_purchase_id)
    assert.lengthOf(details, 1)
    assert.include(details[0].code, `REV-${suffix}`)
  })
})
