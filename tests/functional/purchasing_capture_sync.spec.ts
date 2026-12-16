import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import User from '#models/user'
import CapturePhotoService from '#services/capture_photo_service'
import { UserRole } from '#types/enums'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

test.group('Field capture sync', (group) => {
  let procurement: User
  let staff: User
  let supervisor: User
  let productId: string
  let warehouseId: string
  let divisionId: string
  let visitId: string
  let itemId: string
  let photoId: string
  let photoPath: string
  let proofPath: string
  const suffix = crypto.randomUUID().slice(0, 8)

  group.setup(async () => {
    procurement = await User.create({
      username: `capture-proc-${suffix}`,
      password: 'local-test-password',
      fullName: 'Capture Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `capture-staff-${suffix}`,
      password: 'local-test-password',
      fullName: 'Capture Staff',
      role: UserRole.main_warehouse_staff,
    })
    supervisor = await User.create({
      username: `capture-supervisor-${suffix}`,
      password: 'local-test-password',
      fullName: 'Capture Supervisor',
      role: UserRole.main_warehouse_supervisor,
    })

    const [product, warehouse, division] = await Promise.all([
      db.from('products').select('id').firstOrFail(),
      db.from('warehouses').select('id').firstOrFail(),
      db.from('divisions').select('id').firstOrFail(),
    ])
    productId = product.id
    warehouseId = warehouse.id
    divisionId = division.id

    proofPath = join(tmpdir(), `capture-photo-${suffix}.png`)
    await writeFile(proofPath, Buffer.from(PNG_BASE64, 'base64'))
  })

  group.teardown(async () => {
    if (itemId) {
      await db.from('purchasing_capture_measurements').where('item_id', itemId).delete()
    }
    if (photoPath) {
      await unlink(CapturePhotoService.absolutePath(photoPath)).catch(() => undefined)
    }
    if (visitId) {
      await db.from('purchasing_capture_visits').where('id', visitId).delete()
    }
    await unlink(proofPath).catch(() => undefined)
    await db.from('users').whereIn('id', [procurement.id, staff.id, supervisor.id]).delete()
  })

  test('upserts a visit idempotently and rejects stale versions', async ({ client, assert }) => {
    visitId = crypto.randomUUID()
    const base = {
      name: `Kunjungan ${suffix}`,
      purchaseType: 'local',
      countries: [],
      currency: 'IDR',
      version: 1,
    }

    const created = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    created.assertStatus(200)
    assert.equal(created.body().id, visitId)
    assert.equal(created.body().version, 1)

    const retry = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    retry.assertStatus(200)
    assert.equal(retry.body().version, 1)

    const updated = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, name: `Kunjungan ${suffix} revisi`, version: 2 })
    updated.assertStatus(200)
    assert.equal(updated.body().version, 2)
    assert.equal(updated.body().name, `Kunjungan ${suffix} revisi`)

    const stale = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, name: 'Versi lama' })
    stale.assertStatus(409)
    assert.equal(stale.body().current.version, 2)
  })

  test('upserts an item and validates qty and ownership', async ({ client, assert }) => {
    itemId = crypto.randomUUID()
    const base = {
      visitId,
      name: `Item ${suffix}`,
      qty: 2,
      pricePerUnit: 125000,
      currency: 'IDR',
      productId,
      targetWarehouseId: warehouseId,
      targetDivisionId: divisionId,
      lengthMm: 100,
      widthMm: 50,
      heightMm: 20,
      version: 1,
    }

    const created = await client
      .put(`/api/purchasing/capture/items/${itemId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    created.assertStatus(200)
    assert.equal(created.body().visitId, visitId)
    assert.equal(created.body().qty, 2)

    const decimalQty = await client
      .put(`/api/purchasing/capture/items/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, visitId, qty: 1.5 })
    decimalQty.assertStatus(422)

    const invalidVisit = await client
      .put(`/api/purchasing/capture/items/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, visitId: crypto.randomUUID() })
    invalidVisit.assertStatus(404)
  })

  test('uploads and serves photos idempotently with authorization', async ({ client, assert }) => {
    photoId = crypto.randomUUID()
    const url = `/api/purchasing/capture/items/${itemId}/photos/top`

    const uploaded = await client
      .put(url)
      .loginAs(procurement)
      .withCsrfToken()
      .fields({ id: photoId })
      .file('file', proofPath, { filename: 'item.png', contentType: 'image/png' })
    uploaded.assertStatus(200)
    assert.equal(uploaded.body().id, photoId)
    assert.equal(uploaded.body().side, 'top')
    assert.match(uploaded.body().path, /^purchasing-capture\//)
    assert.lengthOf(uploaded.body().sha256, 64)
    photoPath = uploaded.body().path

    const retry = await client
      .put(url)
      .loginAs(procurement)
      .withCsrfToken()
      .fields({ id: photoId })
      .file('file', proofPath, { filename: 'item.png', contentType: 'image/png' })
    retry.assertStatus(200)
    assert.equal(retry.body().path, photoPath)

    const file = await client.get(`/api/purchasing/capture/photos/${photoId}`).loginAs(procurement)
    file.assertStatus(200)
    assert.include(file.header('content-type') ?? '', 'image/png')

    const supervisorFile = await client
      .get(`/api/purchasing/capture/photos/${photoId}`)
      .loginAs(supervisor)
    supervisorFile.assertStatus(200)

    const denied = await client.get(`/api/purchasing/capture/photos/${photoId}`).loginAs(staff)
    denied.assertStatus(403)

    const anonymous = await client.get(`/api/purchasing/capture/photos/${photoId}`)
    anonymous.assertStatus(401)
  })

  test('upserts photo measurements idempotently and rejects stale versions', async ({
    client,
    assert,
  }) => {
    const measurementId = crypto.randomUUID()
    const base = {
      itemId,
      photoId,
      kind: 'width',
      label: 'Lebar depan',
      points: {
        corners: [
          { x: 0.1, y: 0.1 },
          { x: 0.4, y: 0.1 },
          { x: 0.4, y: 0.3 },
          { x: 0.1, y: 0.3 },
        ],
        start: { x: 0.12, y: 0.12 },
        end: { x: 0.38, y: 0.12 },
        targetKind: 'package',
        targetName: 'Boks',
      },
      reference: { name: 'KTP', widthMm: 85.6, heightMm: 54 },
      measuredMm: 123.4,
      correctedMm: null,
      quality: 'good',
      method: 'photo_manual',
      version: 1,
    }

    const created = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    created.assertStatus(200)
    assert.equal(created.body().id, measurementId)
    assert.equal(created.body().measuredMm, 123.4)
    assert.equal(created.body().version, 1)
    assert.equal(created.body().points.start.x, 0.12)
    assert.equal(created.body().points.targetKind, 'package')
    assert.equal(created.body().points.targetName, 'Boks')

    const retry = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    retry.assertStatus(200)
    assert.equal(retry.body().version, 1)

    const stale = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, measuredMm: 130 })
    stale.assertStatus(409)
    assert.equal(stale.body().current.version, 1)

    const updated = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, correctedMm: 125, version: 2 })
    updated.assertStatus(200)
    assert.equal(updated.body().version, 2)
    assert.equal(updated.body().correctedMm, 125)
    assert.equal(updated.body().measuredMm, 123.4)

    const zero = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, measuredMm: 0 })
    zero.assertStatus(422)

    const unknownItem = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, itemId: crypto.randomUUID() })
    unknownItem.assertStatus(404)

    const denied = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(staff)
      .withCsrfToken()
      .json(base)
    denied.assertStatus(403)
  })

  test('stores quick-mode measurements with card and object boxes', async ({ client, assert }) => {
    const measurementId = crypto.randomUUID()
    const base = {
      itemId,
      photoId,
      kind: 'width',
      label: 'Lebar cepat',
      mode: 'quick',
      shape: 'box',
      view: 'front',
      cardBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.12 },
      objectBox: { x: 0.4, y: 0.2, width: 0.3, height: 0.2 },
      reference: { name: 'KTP', widthMm: 85.6, heightMm: 53.98 },
      measuredMm: 150,
      correctedMm: null,
      quality: 'good',
      method: 'photo_manual',
      version: 1,
    }

    const created = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    created.assertStatus(200)
    assert.equal(created.body().mode, 'quick')
    assert.equal(created.body().shape, 'box')
    assert.equal(created.body().cardBox.width, 0.2)
    assert.equal(created.body().objectBox.height, 0.2)
    assert.isNull(created.body().points)

    const retry = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    retry.assertStatus(200)
    assert.equal(retry.body().version, 1)

    const invalidMode = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, mode: 'fast' })
    invalidMode.assertStatus(422)

    const missingBox = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, objectBox: null })
    missingBox.assertStatus(422)

    const tooLarge = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, measuredMm: 6000 })
    tooLarge.assertStatus(422)
  })

  test('stores line-mode measurements with target and line points', async ({ client, assert }) => {
    const measurementId = crypto.randomUUID()
    const linePoints = {
      cardStart: { x: 0.1, y: 0.1 },
      cardEnd: { x: 0.4, y: 0.1 },
      start: { x: 0.5, y: 0.2 },
      end: { x: 0.8, y: 0.2 },
      targetKind: 'package',
      targetName: null,
      referenceSide: 'short',
    }
    const base = {
      itemId,
      photoId,
      kind: 'length',
      label: 'Kemasan · Panjang',
      mode: 'line',
      shape: 'box',
      view: 'front',
      cardBox: null,
      objectBox: null,
      points: linePoints,
      reference: { name: 'KTP', widthMm: 85.6, heightMm: 53.98 },
      measuredMm: 161.94,
      correctedMm: null,
      quality: 'estimate',
      method: 'photo_manual',
      version: 1,
    }

    const created = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    created.assertStatus(200)
    assert.equal(created.body().mode, 'line')
    assert.equal(created.body().points.targetKind, 'package')
    assert.equal(created.body().points.referenceSide, 'short')
    assert.equal(created.body().points.cardStart.x, 0.1)
    assert.equal(created.body().points.start.x, 0.5)
    assert.equal(created.body().measuredMm, 161.94)

    const retry = await client
      .put(`/api/purchasing/capture/measurements/${measurementId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(base)
    retry.assertStatus(200)
    assert.equal(retry.body().version, 1)

    const missingObjectLine = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, points: { ...linePoints, end: null } })
    missingObjectLine.assertStatus(422)

    const invalidTarget = await client
      .put(`/api/purchasing/capture/measurements/${crypto.randomUUID()}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({ ...base, points: { ...linePoints, targetKind: 'other' } })
    invalidTarget.assertStatus(422)
  })
})
