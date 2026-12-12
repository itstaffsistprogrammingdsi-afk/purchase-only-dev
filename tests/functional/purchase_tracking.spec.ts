import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { existsSync } from 'node:fs'
import { writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import User from '#models/user'
import ImageService from '#services/image_service'
import { resolveUploadPath } from '#services/upload_path'
import { UserRole } from '#types/enums'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

test.group('Purchase tracking', (group) => {
  let procurement: User
  let staff: User
  let batchId: string
  let detailId: string
  let locationAId: string
  let locationBId: string
  let movementId: string
  let imageId: string
  let proofPath: string
  const suffix = crypto.randomUUID().slice(0, 8)

  group.setup(async () => {
    procurement = await User.create({
      username: `tracking-proc-${suffix}`,
      password: 'local-test-password',
      fullName: 'Tracking Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `tracking-staff-${suffix}`,
      password: 'local-test-password',
      fullName: 'Tracking Staff',
      role: UserRole.main_warehouse_staff,
    })

    const [batch, product, supplier] = await Promise.all([
      db.from('purchase_batches').where('batch_number', 'CI-BATCH').firstOrFail(),
      db.from('products').select('id').firstOrFail(),
      db.from('suppliers').select('id').firstOrFail(),
    ])
    batchId = batch.id

    locationAId = crypto.randomUUID()
    locationBId = crypto.randomUUID()
    await db.table('locations').insert([
      {
        id: locationAId,
        type: 'import_movement',
        name: `Tracking A ${suffix}`,
        sort_order: 1,
      },
      {
        id: locationBId,
        type: 'import_movement',
        name: `Tracking B ${suffix}`,
        sort_order: 2,
      },
    ])

    const supplierPurchaseId = crypto.randomUUID()
    await db.table('supplier_purchases').insert({
      id: supplierPurchaseId,
      internal_number: `TRACK-${suffix}`,
      purchase_type: 'local',
      purchase_batch_id: batchId,
      supplier_id: supplier.id,
      currency: 'IDR',
      status: 'finalized',
      workflow_status: 'finalized',
      total_amount: 12000,
      total_paid: 0,
      input_method: 'simple',
    })

    detailId = crypto.randomUUID()
    await db.table('purchase_details').insert({
      id: detailId,
      purchase_id: batchId,
      supplier_purchase_id: supplierPurchaseId,
      product_id: product.id,
      qty: 12,
      supplier_id: supplier.id,
      currency: 'IDR',
      price_per_unit: 1000,
      total_unit_price: 12000,
      total_price: 12000,
      code: `TRACK-DETAIL-${suffix}`,
      purchase_detail_number: 1,
      cbm_per_unit: '0.001000',
      total_cbm: '0.012000',
    })

    proofPath = join(tmpdir(), `tracking-proof-${suffix}.png`)
    await writeFile(proofPath, Buffer.from(PNG_BASE64, 'base64'))
  })

  group.teardown(async () => {
    const movements = await db
      .from('purchase_detail_movements')
      .where('purchase_detail_id', detailId)
      .select('id')
    for (const movement of movements) {
      await ImageService.deleteByOwner(movement.id)
    }

    await db
      .from('purchase_audit_events')
      .whereIn('actor_user_id', [procurement.id, staff.id])
      .delete()
    await db.from('purchase_detail_movements').where('purchase_detail_id', detailId).delete()
    await db.from('purchase_details').where('id', detailId).delete()
    await db.from('supplier_purchases').where('internal_number', `TRACK-${suffix}`).delete()
    await db.from('locations').whereIn('id', [locationAId, locationBId]).delete()
    await db.from('users').whereIn('id', [procurement.id, staff.id]).delete()
    await unlink(proofPath).catch(() => undefined)
  })

  test('lists purchase details with summary and locations', async ({ client, assert }) => {
    const response = await client
      .get('/api/purchase-tracking')
      .qs({ batch: 'CI-BATCH' })
      .loginAs(procurement)

    response.assertStatus(200)
    const body = response.body()
    assert.equal(body.meta.perPage, 500)
    assert.isAtLeast(body.summary.totalProducts, 1)
    assert.isAtLeast(body.summary.totalQuantity, 12)
    assert.isArray(body.locations)
    assert.isTrue(body.locations.some((location: { id: string }) => location.id === locationAId))

    const row = body.data.find((item: { id: string }) => item.id === detailId)
    assert.isDefined(row)
    assert.equal(row.qty, 12)
    assert.lengthOf(row.movements, 0)
    assert.isNull(row.latestLocation)
    assert.isTrue(row.nominalIdr > 0)
  })

  test('creates a movement and writes an audit event', async ({ client, assert }) => {
    const response = await client
      .post('/api/purchase-tracking/movements')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        purchaseDetailId: detailId,
        locationId: locationAId,
        date: '2026-12-12',
      })

    response.assertStatus(201)
    movementId = response.body().id
    assert.equal(response.body().locationId, locationAId)
    assert.equal(response.body().location.name, `Tracking A ${suffix}`)
    assert.include(String(response.body().date), '2026-12-12')

    const audit = await db
      .from('purchase_audit_events')
      .where({
        actor_user_id: procurement.id,
        action: 'purchase_tracking.movement_created',
        resource_id: detailId,
      })
      .first()
    assert.isNotNull(audit)
  })

  test('rejects an unknown location and invalid date', async ({ client }) => {
    const unknown = await client
      .post('/api/purchase-tracking/movements')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        purchaseDetailId: detailId,
        locationId: crypto.randomUUID(),
        date: '2026-12-12',
      })
    unknown.assertStatus(404)

    const invalidDate = await client
      .post('/api/purchase-tracking/movements')
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        purchaseDetailId: detailId,
        locationId: locationAId,
        date: '12-12-2026',
      })
    invalidDate.assertStatus(422)
  })

  test('uploads proof images and lists them', async ({ client, assert }) => {
    const response = await client
      .post('/api/images')
      .loginAs(procurement)
      .withCsrfToken()
      .fields({
        ownerType: 'purchase_detail_movement',
        ownerId: movementId,
      })
      .file('file', proofPath, { filename: 'proof.png', contentType: 'image/png' })

    response.assertStatus(201)
    imageId = response.body().id
    assert.match(response.body().path, /^uploads\/purchase_detail_movement\//)

    const absolutePath = join(resolveUploadPath(), response.body().path.replace(/^uploads\//, ''))
    assert.isTrue(existsSync(absolutePath))

    const list = await client
      .get('/api/images')
      .qs({ ownerType: 'purchase_detail_movement', ownerId: movementId })
      .loginAs(procurement)
    list.assertStatus(200)
    assert.lengthOf(list.body(), 1)
    assert.equal(list.body()[0].id, imageId)
  })

  test('filters by latest location and updates the movement', async ({ client, assert }) => {
    const filtered = await client
      .get('/api/purchase-tracking')
      .qs({ batch: 'CI-BATCH', locationId: locationAId })
      .loginAs(procurement)
    filtered.assertStatus(200)
    assert.isTrue(filtered.body().data.some((item: { id: string }) => item.id === detailId))

    const response = await client
      .put(`/api/purchase-tracking/movements/${movementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ locationId: locationBId, date: '2026-12-13' })

    response.assertStatus(200)
    assert.equal(response.body().locationId, locationBId)
    assert.include(String(response.body().date), '2026-12-13')

    const audit = await db
      .from('purchase_audit_events')
      .where({
        actor_user_id: procurement.id,
        action: 'purchase_tracking.movement_updated',
        resource_id: detailId,
      })
      .first()
    assert.isNotNull(audit)
  })

  test('deletes an individual proof and then the movement with its images', async ({
    client,
    assert,
  }) => {
    const removeImage = await client
      .delete(`/api/images/${imageId}`)
      .loginAs(procurement)
      .withCsrfToken()
    removeImage.assertStatus(204)

    const second = await client
      .post('/api/images')
      .loginAs(procurement)
      .withCsrfToken()
      .fields({
        ownerType: 'purchase_detail_movement',
        ownerId: movementId,
      })
      .file('file', proofPath, { filename: 'proof-2.png', contentType: 'image/png' })
    second.assertStatus(201)
    const secondPath = join(resolveUploadPath(), second.body().path.replace(/^uploads\//, ''))
    imageId = second.body().id

    const removeMovement = await client
      .delete(`/api/purchase-tracking/movements/${movementId}`)
      .loginAs(procurement)
      .withCsrfToken()
    removeMovement.assertStatus(204)

    const image = await db.from('images').where('id', imageId).first()
    assert.isNull(image)
    assert.isFalse(existsSync(secondPath))

    const audit = await db
      .from('purchase_audit_events')
      .where({
        actor_user_id: procurement.id,
        action: 'purchase_tracking.movement_deleted',
        resource_id: detailId,
      })
      .first()
    assert.isNotNull(audit)
  })

  test('returns 404 when deleting the same movement twice', async ({ client }) => {
    const response = await client
      .delete(`/api/purchase-tracking/movements/${movementId}`)
      .loginAs(procurement)
      .withCsrfToken()
    response.assertStatus(404)
  })

  test('requires purchase tracking permission', async ({ client }) => {
    const list = await client.get('/api/purchase-tracking').loginAs(staff)
    list.assertStatus(403)

    const create = await client
      .post('/api/purchase-tracking/movements')
      .loginAs(staff)
      .withCsrfToken()
      .json({ purchaseDetailId: detailId, locationId: locationAId, date: '2026-12-12' })
    create.assertStatus(403)

    const upload = await client
      .post('/api/images')
      .loginAs(staff)
      .withCsrfToken()
      .fields({ ownerType: 'purchase_detail_movement', ownerId: movementId })
      .file('file', proofPath, { filename: 'proof.png', contentType: 'image/png' })
    upload.assertStatus(403)
  })

  test('renders the tracking page', async ({ client }) => {
    const response = await client.get('/purchase-tracking').loginAs(procurement)
    response.assertStatus(200)
  })
})
