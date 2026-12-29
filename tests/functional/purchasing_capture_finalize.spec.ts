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
  const variantIds: string[] = []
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
      await db.from('purchases').whereIn('id', purchaseIds).delete()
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
    if (variantIds.length > 0) {
      await db.from('product_variants').whereIn('id', variantIds).delete()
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
        exchangeRate: 1,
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

  test('finalizes a capture against an existing batch', async ({ client, assert }) => {
    const batchNumber = `EXISTING-FINAL-${suffix}`
    const createdBatch = await client
      .post('/api/purchase-batches')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        batchNumber,
        purchaseType: 'local',
      })
    createdBatch.assertStatus(201)
    const batch = createdBatch.body()
    batchIds.push(batch.id)

    const existingBatchVisitId = crypto.randomUUID()
    visitIds.push(existingBatchVisitId)
    const visit = await client
      .put(`/api/purchasing/capture/visits/${existingBatchVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Existing Batch Test ${suffix}`,
        purchaseBatchId: batch.id,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Existing ${suffix}`,
        supplierInvoiceNumber: `INV-EXISTING-${suffix}`,
        currency: 'IDR',
        exchangeRate: 1,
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
        visitId: existingBatchVisitId,
        productId,
        name: 'Item existing batch',
        qty: 1,
        pricePerUnit: 2000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        diameterMm: 12,
        version: 1,
      })
    item.assertStatus(200)

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${existingBatchVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })

    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'finalized')
    assert.equal(submitted.body().purchaseBatchId, batch.id)

    const supplierPurchaseId = submitted.body().supplierPurchaseId
    const createdSupplierId = submitted.body().supplierId
    purchaseIds.push(supplierPurchaseId)
    supplierIds.push(createdSupplierId)
    const supplierPurchase = await db
      .from('supplier_purchases')
      .where('id', supplierPurchaseId)
      .firstOrFail()
    assert.equal(supplierPurchase.purchase_batch_id, batch.id)
  })

  test('finalizes a capture without a batch as a direct purchase', async ({ client, assert }) => {
    const directVisitId = crypto.randomUUID()
    visitIds.push(directVisitId)
    const visit = await client
      .put(`/api/purchasing/capture/visits/${directVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Direct Purchase Test ${suffix}`,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Direct ${suffix}`,
        supplierInvoiceNumber: `INV-DIRECT-${suffix}`,
        currency: 'IDR',
        exchangeRate: 1,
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
        visitId: directVisitId,
        productId,
        name: 'Item direct purchase',
        qty: 1,
        pricePerUnit: 3000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        diameterMm: 14,
        version: 1,
      })
    item.assertStatus(200)

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${directVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })

    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'finalized')
    assert.isNull(submitted.body().purchaseBatchId)

    const supplierPurchaseId = submitted.body().supplierPurchaseId
    const createdSupplierId = submitted.body().supplierId
    purchaseIds.push(supplierPurchaseId)
    supplierIds.push(createdSupplierId)
    const supplierPurchase = await db
      .from('supplier_purchases')
      .where('id', supplierPurchaseId)
      .firstOrFail()
    assert.isNull(supplierPurchase.purchase_batch_id)

    const compatibility = await db.from('purchases').where('id', supplierPurchaseId).firstOrFail()
    assert.isNull(compatibility.batch_number)
    assert.isTrue(String(compatibility.purchase_number).startsWith('DIRECT/'))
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
        exchangeRate: 1,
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
        shape: 'cylinder',
        diameterMm: 30,
        heightMm: 90,
        measureMethod: 'manual',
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
    assert.equal(request.payload.shape, 'cylinder')
    assert.equal(request.payload.measureMethod, 'manual')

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
    const createdProduct = await db
      .from('products')
      .where('id', created.body().product.id)
      .firstOrFail()
    assert.equal(createdProduct.shape, 'cylinder')
    assert.equal(Number(createdProduct.diameter_cm), 3)
    assert.equal(Number(createdProduct.height_cm), 9)
    assert.equal(Number(createdProduct.length_cm), 0)
    assert.equal(Number(createdProduct.cbm_per_unit).toFixed(6), '0.000081')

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

  test('resumes a pending review only when resume is requested', async ({ client, assert }) => {
    const resumeVisitId = crypto.randomUUID()
    visitIds.push(resumeVisitId)
    const productRef = crypto.randomUUID()
    const productName = `Produk Resume ${suffix}`
    const batchNumber = `RESUME-TEST-${suffix}`

    const visit = await client
      .put(`/api/purchasing/capture/visits/${resumeVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Resume Test ${suffix}`,
        batchNumber,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Resume ${suffix}`,
        supplierInvoiceNumber: `INV-RES-${suffix}`,
        currency: 'IDR',
        exchangeRate: 1,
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
        visitId: resumeVisitId,
        productRef,
        name: productName,
        categoryId,
        unit: 'Pcs',
        qty: 1,
        pricePerUnit: 4000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        diameterMm: 25,
        version: 1,
      })
    item.assertStatus(200)

    const clientMutationId = crypto.randomUUID()
    const submitBody = {
      clientMutationId,
      fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
      version: 1,
    }

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${resumeVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(submitBody)
    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'pending_review')
    const requestId = submitted.body().blockers[0].requestId
    requestIds.push(requestId)
    assert.isString(requestId)

    // Simulasikan request sudah dipenuhi tanpa auto-resume dari controller.
    await db
      .from('purchase_master_data_requests')
      .where('id', requestId)
      .update({ status: 'fulfilled', resolved_master_id: productId })

    const withoutResume = await client
      .post(`/api/purchasing/capture/visits/${resumeVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(submitBody)
    withoutResume.assertStatus(200)
    assert.equal(withoutResume.body().status, 'pending_review')

    const linkBefore = await db
      .from('purchase_capture_links')
      .where('visit_id', resumeVisitId)
      .firstOrFail()
    assert.equal(linkBefore.status, 'pending_review')

    const resumed = await client
      .post(`/api/purchasing/capture/visits/${resumeVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...submitBody, resume: true })
    resumed.assertStatus(200)
    assert.equal(resumed.body().status, 'finalized')
    purchaseIds.push(resumed.body().supplierPurchaseId)
    batchIds.push(resumed.body().purchaseBatchId)
    supplierIds.push(resumed.body().supplierId)

    const linkAfter = await db
      .from('purchase_capture_links')
      .where('visit_id', resumeVisitId)
      .firstOrFail()
    assert.equal(linkAfter.status, 'finalized')

    const details = await db
      .from('purchase_details')
      .where('supplier_purchase_id', resumed.body().supplierPurchaseId)
    assert.lengthOf(details, 1)

    const captureItem = await db.from('purchasing_capture_items').where('id', itemId).firstOrFail()
    assert.equal(captureItem.purchase_detail_id, details[0].id)
  })

  test('finalizes a local visit without invoice and normalizes IDR exchange rate', async ({
    client,
    assert,
  }) => {
    const rateVisitId = crypto.randomUUID()
    visitIds.push(rateVisitId)

    const visit = await client
      .put(`/api/purchasing/capture/visits/${rateVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Rate Test ${suffix}`,
        batchNumber: `RATE-TEST-${suffix}`,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Rate ${suffix}`,
        currency: 'USD',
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
        visitId: rateVisitId,
        productId,
        name: 'Item rate',
        qty: 1,
        pricePerUnit: 1000,
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        shape: 'box',
        lengthMm: 100,
        widthMm: 100,
        heightMm: 100,
        version: 1,
      })

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${rateVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })

    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'finalized')
    const ratePurchaseId = submitted.body().supplierPurchaseId
    purchaseIds.push(ratePurchaseId)
    batchIds.push(submitted.body().purchaseBatchId)
    supplierIds.push(submitted.body().supplierId)

    const stored = await db.from('supplier_purchases').where('id', ratePurchaseId).firstOrFail()
    assert.equal(stored.currency, 'IDR')
    assert.equal(Number(stored.exchange_rate), 1)
    assert.isNull(stored.supplier_invoice_number)
  })

  test('finalizes two variants of one product as separate detail lines', async ({
    client,
    assert,
  }) => {
    const variantVisitId = crypto.randomUUID()
    visitIds.push(variantVisitId)
    const batchNumber = `VAR-TEST-${suffix}`

    const visit = await client
      .put(`/api/purchasing/capture/visits/${variantVisitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Varian Test ${suffix}`,
        batchNumber,
        purchaseType: 'local',
        countries: [],
        supplierName: `Toko Varian ${suffix}`,
        supplierInvoiceNumber: `INV-VAR-${suffix}`,
        currency: 'IDR',
        exchangeRate: 1,
        warehouseId,
        divisionId,
        version: 1,
      })
    visit.assertStatus(200)

    const merahId = crypto.randomUUID()
    const kuningId = crypto.randomUUID()
    const base = {
      visitId: variantVisitId,
      productId,
      name: `Tumbler ${suffix}`,
      targetWarehouseId: warehouseId,
      targetDivisionId: divisionId,
      diameterMm: 70,
      heightMm: 180,
      version: 1,
    }

    const merah = await client
      .put(`/api/purchasing/capture/items/${merahId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        ...base,
        qty: 2,
        pricePerUnit: 1000,
        variantName: `Merah-${suffix}`,
        variantCode: `MERAH-${suffix}`,
      })
    merah.assertStatus(200)
    const merahVariantId = merah.body().variantId
    assert.isString(merahVariantId)
    variantIds.push(merahVariantId)

    const kuning = await client
      .put(`/api/purchasing/capture/items/${kuningId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        ...base,
        qty: 3,
        pricePerUnit: 1500,
        variantName: `Kuning-${suffix}`,
        variantCode: `KUNING-${suffix}`,
      })
    kuning.assertStatus(200)
    const kuningVariantId = kuning.body().variantId
    assert.isString(kuningVariantId)
    variantIds.push(kuningVariantId)

    const submitted = await client
      .post(`/api/purchasing/capture/visits/${variantVisitId}/submit`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        clientMutationId: crypto.randomUUID(),
        fieldFinalizedAt: '2026-12-14T10:00:00+07:00',
        version: 1,
      })
    submitted.assertStatus(200)
    assert.equal(submitted.body().status, 'finalized')
    const variantPurchaseId = submitted.body().supplierPurchaseId
    purchaseIds.push(variantPurchaseId)
    batchIds.push(submitted.body().purchaseBatchId)
    supplierIds.push(submitted.body().supplierId)

    const details = await db
      .from('purchase_details')
      .where('supplier_purchase_id', variantPurchaseId)
    assert.lengthOf(details, 2)

    const items = await db
      .from('supplier_purchase_items')
      .where('supplier_purchase_id', variantPurchaseId)
      .orderBy('qty', 'asc')
    assert.lengthOf(items, 2)
    assert.equal(items[0].product_id, productId)
    assert.equal(items[1].product_id, productId)
    assert.equal(Number(items[0].qty), 2)
    assert.equal(Number(items[1].qty), 3)
    assert.equal(Number(items[0].price_per_unit), 1000)
    assert.equal(Number(items[1].price_per_unit), 1500)

    const captureItems = await db.from('purchasing_capture_items').where('visit_id', variantVisitId)
    assert.lengthOf(captureItems, 2)
    const byId = new Map(captureItems.map((row) => [String(row.id), row]))
    assert.equal(byId.get(merahId)?.variant_label, `Merah-${suffix}`)
    assert.equal(byId.get(kuningId)?.variant_label, `Kuning-${suffix}`)
    assert.equal(byId.get(merahId)?.variant_id, merahVariantId)
    assert.equal(byId.get(kuningId)?.variant_id, kuningVariantId)
  })
})
