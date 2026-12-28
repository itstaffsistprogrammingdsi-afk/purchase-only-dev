import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import User from '#models/user'
import CapturePhotoService from '#services/capture_photo_service'
import { UserRole } from '#types/enums'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

test.group('Purchase measurement approval flow', (group) => {
  let worker: User
  let supervisor: User
  let superadmin: User
  let cogsUser: User
  let batchId: string
  let supplierId: string
  let productId: string
  let warehouseId: string
  let divisionId: string
  let markingCodeId: string
  const suffix = crypto.randomUUID().slice(0, 8)
  const detailIds: string[] = []
  const supplierPurchaseIds: string[] = []
  const requestIds: string[] = []
  const visitIds: string[] = []
  const captureItemIds: string[] = []
  const photoIds: string[] = []
  const storedPhotoPaths: string[] = []

  group.setup(async () => {
    worker = await User.create({
      username: `measure-worker-${suffix}`,
      password: 'local-test-password',
      fullName: 'Measure Worker',
      role: UserRole.main_warehouse_staff,
    })
    supervisor = await User.create({
      username: `measure-supervisor-${suffix}`,
      password: 'local-test-password',
      fullName: 'Measure Supervisor',
      role: UserRole.main_warehouse_supervisor,
    })
    superadmin = await User.create({
      username: `measure-admin-${suffix}`,
      password: 'local-test-password',
      fullName: 'Measure Admin',
      role: UserRole.superadmin,
    })
    cogsUser = await User.create({
      username: `measure-cogs-${suffix}`,
      password: 'local-test-password',
      fullName: 'Measure Cogs',
      role: UserRole.cogs_staff,
    })

    productId = crypto.randomUUID()
    await db.table('products').insert({
      id: productId,
      name: `Produk Ukur ${suffix}`,
      code: `UKUR-${suffix}`,
      shape: 'box',
      length_cm: 0,
      width_cm: 0,
      height_cm: 0,
      diameter_cm: 0,
      cbm_per_unit: 0,
      created_at: new Date(),
      updated_at: new Date(),
    })

    supplierId = crypto.randomUUID()
    await db.table('suppliers').insert({
      id: supplierId,
      name: `Supplier Ukur ${suffix}`,
      code: `SUP-UKUR-${suffix}`,
      created_at: new Date(),
      updated_at: new Date(),
    })

    batchId = crypto.randomUUID()
    const batchNumber = `BATCH-UKUR-${suffix}`
    await db.table('purchase_batches').insert({
      id: batchId,
      batch_number: batchNumber,
      purchase_type: 'local',
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchases').insert({
      id: batchId,
      purchase_number: `BATCH/${batchNumber}`,
      purchase_type: 'local',
      batch_number: batchNumber,
      created_at: new Date(),
      updated_at: new Date(),
    })

    const [warehouse, division] = await Promise.all([
      db.from('warehouses').select('id').firstOrFail(),
      db.from('divisions').select('id').firstOrFail(),
    ])
    warehouseId = warehouse.id
    divisionId = division.id

    markingCodeId = crypto.randomUUID()
    await db.table('marking_codes').insert({
      id: markingCodeId,
      code: `GZ/${batchNumber}/LUMINA/28122026/SEA/001`,
      purchase_id: batchId,
      supplier_id: supplierId,
      prefix: 'GZ',
      segment_1: batchNumber,
      segment_2: 'LUMINA',
      segment_3: '28122026',
      segment_4: 'SEA',
      shipment_method: 'SEA',
      supplier_code: 'LUMINA',
      running_number: 1,
      created_at: new Date(),
      updated_at: new Date(),
    })
  })

  group.teardown(async () => {
    if (photoIds.length > 0) {
      await db.from('purchasing_capture_photos').whereIn('id', photoIds).delete()
    }
    for (const path of storedPhotoPaths) {
      await unlink(CapturePhotoService.absolutePath(path)).catch(() => undefined)
    }
    if (captureItemIds.length > 0) {
      await db.from('purchasing_capture_items').whereIn('id', captureItemIds).delete()
    }
    if (visitIds.length > 0) {
      await db.from('purchasing_capture_visits').whereIn('id', visitIds).delete()
    }
    if (detailIds.length > 0) {
      await db
        .from('purchase_detail_measurements')
        .whereIn('purchase_detail_id', detailIds)
        .delete()
      await db.from('marking_code_details').whereIn('purchase_detail_id', detailIds).delete()
    }
    await db.from('marking_codes').where('id', markingCodeId).delete()
    if (detailIds.length > 0) {
      await db.from('purchase_details').whereIn('id', detailIds).delete()
    }
    if (supplierPurchaseIds.length > 0) {
      await db.from('supplier_purchases').whereIn('id', supplierPurchaseIds).delete()
    }
    if (requestIds.length > 0) {
      await db.from('purchase_master_data_requests').whereIn('id', requestIds).delete()
      await db.from('purchase_audit_events').whereIn('resource_id', requestIds).delete()
    }
    if (detailIds.length > 0) {
      await db.from('purchase_audit_events').whereIn('resource_id', detailIds).delete()
    }
    await db.from('purchase_audit_events').where('resource_id', productId).delete()
    await db.from('purchases').where('id', batchId).delete()
    await db.from('purchase_batches').where('id', batchId).delete()
    await db.from('products').where('id', productId).delete()
    await db.from('suppliers').where('id', supplierId).delete()
    await db.from('users').whereIn('id', [worker.id, supervisor.id, superadmin.id]).delete()
  })

  async function createDetail() {
    const supplierPurchaseId = crypto.randomUUID()
    supplierPurchaseIds.push(supplierPurchaseId)
    await db.table('supplier_purchases').insert({
      id: supplierPurchaseId,
      internal_number: `PS-UKUR-${crypto.randomUUID().slice(0, 8)}`,
      purchase_type: 'local',
      purchase_batch_id: batchId,
      supplier_id: supplierId,
      currency: 'IDR',
      status: 'finalized',
      workflow_status: 'finalized',
      total_amount: 0,
      total_paid: 0,
      finalized_at: new Date(),
      created_at: new Date(),
      updated_at: new Date(),
    })

    const detailId = crypto.randomUUID()
    detailIds.push(detailId)
    await db.table('purchase_details').insert({
      id: detailId,
      purchase_id: batchId,
      supplier_purchase_id: supplierPurchaseId,
      product_id: productId,
      qty: 1,
      supplier_id: supplierId,
      target_warehouse_id: warehouseId,
      target_division_id: divisionId,
      cbm_per_unit: 0,
      total_cbm: 0,
      measurement_status: 'pending',
      purchase_detail_number: detailIds.length,
      code: `DETAIL-UKUR-${suffix}-${detailIds.length}`,
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('marking_code_details').insert({
      id: crypto.randomUUID(),
      marking_code_id: markingCodeId,
      purchase_detail_id: detailId,
      line_no: detailIds.length,
      qty: 1,
      created_at: new Date(),
      updated_at: new Date(),
    })
    return detailId
  }

  test('measurement creates an update request and gates ready for inbound', async ({
    client,
    assert,
  }) => {
    const detailId = await createDetail()

    const before = await client.get(`/api/purchases/${batchId}`).loginAs(worker)
    before.assertStatus(200)
    const beforeRow = before.body().details.find((row: { id: string }) => row.id === detailId)
    assert.equal(beforeRow.status, 'pending_measurement')
    assert.equal(beforeRow.measurementRequest, null)

    const saved = await client
      .put(`/api/purchases/${detailId}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({
        shape: 'box',
        lengthMm: 200,
        widthMm: 100,
        heightMm: 50,
        source: 'web_photo',
      })

    saved.assertStatus(200)
    assert.equal(saved.body().measurementStatus, 'completed')
    assert.equal(saved.body().source, 'web_photo')
    assert.equal(saved.body().method, 'photo_analysis')
    assert.exists(saved.body().masterDataRequest)
    requestIds.push(saved.body().masterDataRequest.id)

    const measurement = await db
      .from('purchase_detail_measurements')
      .where('purchase_detail_id', detailId)
      .firstOrFail()
    assert.equal(measurement.method, 'photo_analysis')
    assert.equal(measurement.source, 'web_photo')

    const request = await db
      .from('purchase_master_data_requests')
      .where('id', saved.body().masterDataRequest.id)
      .firstOrFail()
    assert.equal(request.request_type, 'product')
    assert.equal(request.source, 'warehouse_measurement')
    assert.equal(request.source_entity_id, detailId)
    assert.equal(request.status, 'submitted')
    assert.equal(request.payload.kind, 'dimension_update')
    assert.equal(request.payload.productId, productId)
    assert.equal(request.payload.purchaseDetailId, detailId)
    assert.equal(request.payload.shape, 'box')
    assert.equal(Number(request.payload.lengthMm), 200)
    assert.equal(Number(request.payload.widthMm), 100)
    assert.equal(Number(request.payload.heightMm), 50)

    const product = await db.from('products').where('id', productId).firstOrFail()
    assert.equal(Number(product.length_cm), 0)

    const after = await client.get(`/api/purchases/${batchId}`).loginAs(worker)
    after.assertStatus(200)
    const afterRow = after.body().details.find((row: { id: string }) => row.id === detailId)
    assert.equal(afterRow.measurementStatus, 'completed')
    assert.equal(afterRow.status, 'ready_for_inbound')
    assert.equal(afterRow.measurementRequest.id, saved.body().masterDataRequest.id)
    assert.equal(afterRow.measurementRequest.status, 'submitted')
  })

  test('repeat measurements update one open request and identical master values skip request', async ({
    client,
    assert,
  }) => {
    const detailId = await createDetail()
    const first = await client
      .put(`/api/purchases/${detailId}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({ shape: 'box', lengthMm: 200, widthMm: 100, heightMm: 50 })
    first.assertStatus(200)
    const requestId = first.body().masterDataRequest.id
    requestIds.push(requestId)

    const second = await client
      .put(`/api/purchases/${detailId}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({ shape: 'box', lengthMm: 200, widthMm: 120, heightMm: 50 })
    second.assertStatus(200)
    assert.equal(second.body().masterDataRequest.id, requestId)

    const requests = await db
      .from('purchase_master_data_requests')
      .where({ source: 'warehouse_measurement', source_entity_id: detailId })
    assert.lengthOf(requests, 1)
    assert.equal(Number(requests[0].payload.widthMm), 120)

    await db.from('products').where('id', productId).update({
      shape: 'box',
      length_cm: 20,
      width_cm: 12,
      height_cm: 5,
      diameter_cm: 0,
      cbm_per_unit: 0.0012,
      updated_at: new Date(),
    })

    const detailId2 = await createDetail()
    const same = await client
      .put(`/api/purchases/${detailId2}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({ shape: 'box', lengthMm: 200, widthMm: 120, heightMm: 50 })
    same.assertStatus(200)
    assert.isNull(same.body().masterDataRequest)
    const extra = await db
      .from('purchase_master_data_requests')
      .where({ source: 'warehouse_measurement', source_entity_id: detailId2 })
    assert.lengthOf(extra, 0)
  })

  test('measurement refreshes a pending offline capture product request', async ({
    client,
    assert,
  }) => {
    const detailId = await createDetail()
    const requestId = crypto.randomUUID()
    requestIds.push(requestId)
    const visitId = crypto.randomUUID()
    visitIds.push(visitId)
    const captureItemId = crypto.randomUUID()
    captureItemIds.push(captureItemId)

    await db.table('purchasing_capture_visits').insert({
      id: visitId,
      user_id: worker.id,
      name: `Kunjungan Ukur ${suffix}`,
      version: 1,
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchase_master_data_requests').insert({
      id: requestId,
      request_type: 'product',
      requested_by: worker.id,
      payload: {
        name: `Produk Ukur ${suffix}`,
        captureItemId,
        visitId,
        productRef: crypto.randomUUID(),
        shape: 'box',
      },
      status: 'submitted',
      source: 'offline_capture',
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchasing_capture_items').insert({
      id: captureItemId,
      visit_id: visitId,
      name: `Produk Ukur ${suffix}`,
      qty: 1,
      price_per_unit: 1000,
      version: 1,
      product_ref: crypto.randomUUID(),
      master_data_request_id: requestId,
      purchase_detail_id: detailId,
      created_at: new Date(),
      updated_at: new Date(),
    })

    const saved = await client
      .put(`/api/purchases/${detailId}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({ shape: 'box', lengthMm: 150, widthMm: 80, heightMm: 40 })
    saved.assertStatus(200)
    assert.equal(saved.body().masterDataRequest.id, requestId)

    const request = await db
      .from('purchase_master_data_requests')
      .where('id', requestId)
      .firstOrFail()
    assert.equal(Number(request.payload.lengthMm), 150)
    assert.equal(Number(request.payload.widthMm), 80)
    assert.equal(Number(request.payload.heightMm), 40)
    const extra = await db
      .from('purchase_master_data_requests')
      .where({ source: 'warehouse_measurement', source_entity_id: detailId })
    assert.lengthOf(extra, 0)
  })

  test('reviewer approves a measurement request into the product master', async ({
    client,
    assert,
  }) => {
    await db.from('products').where('id', productId).update({
      shape: 'box',
      length_cm: 0,
      width_cm: 0,
      height_cm: 0,
      diameter_cm: 0,
      cbm_per_unit: 0,
      updated_at: new Date(),
    })
    const detailId = await createDetail()
    const saved = await client
      .put(`/api/purchases/${detailId}/measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({ shape: 'box', lengthMm: 200, widthMm: 120, heightMm: 50, source: 'web_photo' })
    saved.assertStatus(200)
    const requestId = saved.body().masterDataRequest.id
    requestIds.push(requestId)

    const forbidden = await client
      .post(`/api/master-data-requests/${requestId}/approve-measurement`)
      .loginAs(worker)
      .withCsrfToken()
      .json({})
    forbidden.assertStatus(403)

    const approved = await client
      .post(`/api/master-data-requests/${requestId}/approve-measurement`)
      .loginAs(supervisor)
      .withCsrfToken()
      .json({ notes: 'Sesuai hasil ukur' })
    approved.assertStatus(200)
    assert.equal(approved.body().status, 'fulfilled')
    assert.equal(approved.body().resolvedMasterId, productId)
    assert.equal(approved.body().reviewedBy, supervisor.id)

    const product = await db.from('products').where('id', productId).firstOrFail()
    assert.equal(product.shape, 'box')
    assert.equal(Number(product.length_cm), 20)
    assert.equal(Number(product.width_cm), 12)
    assert.equal(Number(product.height_cm), 5)
    assert.equal(Number(product.diameter_cm), 0)
    assert.equal(Number(product.cbm_per_unit), 0.0012)

    const audit = await db
      .from('purchase_audit_events')
      .where({ resource_id: requestId, action: 'master_data_request.measurement_approved' })
      .firstOrFail()
    assert.equal(audit.actor_user_id, supervisor.id)

    const repeat = await client
      .post(`/api/master-data-requests/${requestId}/approve-measurement`)
      .loginAs(supervisor)
      .withCsrfToken()
      .json({})
    repeat.assertStatus(409)
  })

  test('approve-measurement rejects non-measurement requests and missing products', async ({
    client,
  }) => {
    const manual = await client
      .post('/api/master-data-requests')
      .loginAs(worker)
      .withCsrfToken()
      .json({ requestType: 'product', payload: { name: 'Manual' } })
    manual.assertStatus(201)
    requestIds.push(manual.body().id)

    const wrongSource = await client
      .post(`/api/master-data-requests/${manual.body().id}/approve-measurement`)
      .loginAs(supervisor)
      .withCsrfToken()
      .json({})
    wrongSource.assertStatus(422)

    const badRequestId = crypto.randomUUID()
    requestIds.push(badRequestId)
    await db.table('purchase_master_data_requests').insert({
      id: badRequestId,
      request_type: 'product',
      requested_by: worker.id,
      payload: {
        kind: 'dimension_update',
        productId: crypto.randomUUID(),
        shape: 'box',
        lengthMm: 100,
        widthMm: 100,
        heightMm: 100,
        cbmPerUnit: 0.001,
      },
      status: 'submitted',
      source: 'warehouse_measurement',
      source_entity_id: crypto.randomUUID(),
      created_at: new Date(),
      updated_at: new Date(),
    })

    const missing = await client
      .post(`/api/master-data-requests/${badRequestId}/approve-measurement`)
      .loginAs(supervisor)
      .withCsrfToken()
      .json({})
    missing.assertStatus(404)
  })

  test('master data request list includes capture photos and field photo access is guarded', async ({
    client,
    assert,
  }) => {
    const detailId = await createDetail()
    const requestId = crypto.randomUUID()
    requestIds.push(requestId)
    const visitId = crypto.randomUUID()
    visitIds.push(visitId)
    const captureItemId = crypto.randomUUID()
    captureItemIds.push(captureItemId)
    const photoId = crypto.randomUUID()
    photoIds.push(photoId)

    const relativePath = `purchasing-capture/test-${suffix}-${photoId}.png`
    const absolutePath = CapturePhotoService.absolutePath(relativePath)
    await mkdir(dirname(absolutePath), { recursive: true })
    await writeFile(absolutePath, Buffer.from(PNG_BASE64, 'base64'))
    storedPhotoPaths.push(relativePath)

    await db.table('purchasing_capture_visits').insert({
      id: visitId,
      user_id: worker.id,
      name: `Kunjungan Foto ${suffix}`,
      version: 1,
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchase_master_data_requests').insert({
      id: requestId,
      request_type: 'product',
      requested_by: worker.id,
      payload: { name: `Produk Foto ${suffix}`, captureItemId },
      status: 'submitted',
      source: 'offline_capture',
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchasing_capture_items').insert({
      id: captureItemId,
      visit_id: visitId,
      name: `Produk Foto ${suffix}`,
      qty: 1,
      price_per_unit: 0,
      version: 1,
      master_data_request_id: requestId,
      purchase_detail_id: detailId,
      created_at: new Date(),
      updated_at: new Date(),
    })
    await db.table('purchasing_capture_photos').insert({
      id: photoId,
      item_id: captureItemId,
      side: 'front',
      path: relativePath,
      sha256: 'a'.repeat(64),
      created_at: new Date(),
      updated_at: new Date(),
    })

    const list = await client.get('/api/master-data-requests').loginAs(supervisor)
    list.assertStatus(200)
    const request = list.body().find((row: { id: string }) => row.id === requestId)
    assert.deepEqual(request.photos, [{ id: photoId, side: 'front' }])

    const allowed = await client
      .get(`/api/purchases/${batchId}/field-photos/${photoId}`)
      .loginAs(worker)
    allowed.assertStatus(200)
    assert.include(allowed.header('content-type') ?? '', 'image/png')

    const otherPurchase = await client
      .get(`/api/purchases/${crypto.randomUUID()}/field-photos/${photoId}`)
      .loginAs(worker)
    otherPurchase.assertStatus(404)

    const denied = await client
      .get(`/api/purchases/${batchId}/field-photos/${photoId}`)
      .loginAs(cogsUser)
    denied.assertStatus(403)

    const anonymous = await client.get(`/api/purchases/${batchId}/field-photos/${photoId}`)
    anonymous.assertStatus(401)
  })
})
