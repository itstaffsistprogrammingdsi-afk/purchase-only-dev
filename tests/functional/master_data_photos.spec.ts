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

test.group('Master data product photos', (group) => {
  let procurement: User
  let staff: User
  let superadmin: User
  let productId: string
  let warehouseId: string
  let divisionId: string
  let visitId: string
  let proofPath: string
  const suffix = crypto.randomUUID().slice(0, 8)
  const storedPaths: string[] = []

  group.setup(async () => {
    procurement = await User.create({
      username: `photo-proc-${suffix}`,
      password: 'local-test-password',
      fullName: 'Photo Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `photo-staff-${suffix}`,
      password: 'local-test-password',
      fullName: 'Photo Staff',
      role: UserRole.main_warehouse_staff,
    })
    superadmin = await User.create({
      username: `photo-admin-${suffix}`,
      password: 'local-test-password',
      fullName: 'Photo Admin',
      role: UserRole.superadmin,
    })

    productId = crypto.randomUUID()
    await db.table('products').insert({
      id: productId,
      name: `Produk Foto ${suffix}`,
      code: `FOTO-${suffix}`,
    })

    const [warehouse, division] = await Promise.all([
      db.from('warehouses').select('id').firstOrFail(),
      db.from('divisions').select('id').firstOrFail(),
    ])
    warehouseId = warehouse.id
    divisionId = division.id

    proofPath = join(tmpdir(), `master-product-photo-${suffix}.png`)
    await writeFile(proofPath, Buffer.from(PNG_BASE64, 'base64'))
  })

  group.teardown(async () => {
    for (const path of storedPaths) {
      await unlink(CapturePhotoService.absolutePath(path)).catch(() => undefined)
    }
    if (visitId) await db.from('purchasing_capture_visits').where('id', visitId).delete()
    if (productId) await db.from('products').where('id', productId).delete()
    const userIds = [procurement.id, staff.id, superadmin.id].filter(Boolean) as string[]
    await db.from('auth_access_tokens').whereIn('tokenable_id', userIds).delete()
    await db.from('users').whereIn('id', userIds).delete()
    await unlink(proofPath).catch(() => undefined)
  })

  test('falls back to capture photos and serves them through authenticated routes', async ({
    client,
    assert,
  }) => {
    visitId = crypto.randomUUID()
    const createdVisit = await client
      .put(`/api/purchasing/capture/visits/${visitId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        name: `Kunjungan Foto ${suffix}`,
        purchaseType: 'local',
        countries: [],
        currency: 'IDR',
        version: 1,
      })
    createdVisit.assertStatus(200)

    const itemId = crypto.randomUUID()
    const createdItem = await client
      .put(`/api/purchasing/capture/items/${itemId}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json({
        visitId,
        productId,
        name: `Produk Foto ${suffix}`,
        qty: 1,
        pricePerUnit: 1000,
        currency: 'IDR',
        targetWarehouseId: warehouseId,
        targetDivisionId: divisionId,
        version: 1,
      })
    createdItem.assertStatus(200)

    const upload = async (side: string) => {
      const photoId = crypto.randomUUID()
      const response = await client
        .put(`/api/purchasing/capture/items/${itemId}/photos/${side}`)
        .loginAs(procurement)
        .withCsrfToken()
        .fields({ id: photoId })
        .file('file', proofPath, { filename: `${side}.png`, contentType: 'image/png' })
      response.assertStatus(200)
      storedPaths.push(response.body().path)
      return photoId
    }

    const rightPhotoId = await upload('right')
    const leftPhotoId = await upload('left')
    const frontPhotoId = await upload('front')

    const products = await client
      .get(`/api/master/products?include=images&search=${encodeURIComponent(suffix)}`)
      .loginAs(superadmin)
    products.assertStatus(200)
    const product = products.body().find((row: { id: string }) => row.id === productId)
    assert.exists(product)
    assert.equal(product.front_image_path, `/api/master/products/photos/${frontPhotoId}`)
    assert.equal(product.side_image_path, `/api/master/products/photos/${rightPhotoId}`)
    assert.notEqual(rightPhotoId, leftPhotoId)

    const served = await client.get(`/api/master/products/photos/${frontPhotoId}`).loginAs(staff)
    served.assertStatus(200)
    assert.include(served.header('content-type') ?? '', 'image/png')

    const missing = await client
      .get(`/api/master/products/photos/${crypto.randomUUID()}`)
      .loginAs(superadmin)
    missing.assertStatus(404)

    const invalid = await client.get('/api/master/products/photos/bukan-uuid').loginAs(superadmin)
    invalid.assertStatus(404)

    const anonymous = await client.get(`/api/master/products/photos/${frontPhotoId}`)
    anonymous.assertStatus(401)

    const bootstrap = await client.get('/api/purchasing/capture/bootstrap').loginAs(procurement)
    bootstrap.assertStatus(200)
    const bootProduct = bootstrap
      .body()
      .masters.products.find((row: { id: string }) => row.id === productId)
    assert.equal(bootProduct.imageUrl, `/api/purchasing/capture/photos/${frontPhotoId}`)

    const login = await client.post('/api/mobile/login').json({
      username: superadmin.username,
      password: 'local-test-password',
    })
    login.assertStatus(200)
    const token = (login.body() as { token: string }).token
    const mobileBootstrap = await client
      .get('/api/mobile/capture/bootstrap')
      .header('Authorization', `Bearer ${token}`)
    mobileBootstrap.assertStatus(200)
    const mobileProduct = mobileBootstrap
      .body()
      .masters.products.find((row: { id: string }) => row.id === productId)
    assert.equal(mobileProduct.imageUrl, `/api/purchasing/capture/photos/${frontPhotoId}`)

    const mobilePhoto = await client
      .get(`/api/mobile/capture/photos/${frontPhotoId}`)
      .header('Authorization', `Bearer ${token}`)
    mobilePhoto.assertStatus(200)
    assert.include(mobilePhoto.header('content-type') ?? '', 'image/png')
  })
})
