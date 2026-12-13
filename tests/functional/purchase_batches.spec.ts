import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { PurchaseType, UserRole } from '#types/enums'

test.group('Purchase batch and compatibility bridge', (group) => {
  let procurementUser: User
  let staffUser: User
  const createdBatchNumbers: string[] = []

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    procurementUser = await User.create({
      username: `batch-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })
    staffUser = await User.create({
      username: `batch-staff-${suffix}`,
      password,
      fullName: 'Main Staff',
      role: UserRole.main_warehouse_staff,
    })
  })

  group.teardown(async () => {
    if (createdBatchNumbers.length > 0) {
      const batches = await db
        .from('purchase_batches')
        .whereIn('batch_number', createdBatchNumbers)
        .select('id')

      const ids = batches.map((batch) => batch.id)
      await db.from('purchase_audit_events').whereIn('resource_id', ids).delete()
      await db.from('purchases').whereIn('id', ids).delete()
      await db.from('purchase_batches').whereIn('id', ids).delete()
    }

    await db.from('users').whereIn('id', [procurementUser.id, staffUser.id]).delete()
  })

  test('a new batch always gets a purchases row with the same id', async ({ client, assert }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const batchNumber = `TEST-BATCH-${suffix}`
    createdBatchNumbers.push(batchNumber)

    const response = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        batchNumber,
        purchaseType: PurchaseType.import,
        countries: ['CHN', 'VNM'],
        exchangeRate: 16_000,
        targetCbm: 12.5,
      })

    response.assertStatus(201)

    const batch = response.body()
    const compatibility = await db.from('purchases').where('id', batch.id).firstOrFail()

    assert.equal(compatibility.id, batch.id)
    assert.equal(compatibility.batch_number, batchNumber)
    assert.equal(compatibility.purchase_type, PurchaseType.import)
    assert.equal(compatibility.country, 'CHN')
    assert.deepEqual(batch.countries, ['CHN', 'VNM'])
    const storedBatch = await db.from('purchase_batches').where('id', batch.id).firstOrFail()
    assert.deepEqual(storedBatch.countries, ['CHN', 'VNM'])
    assert.equal(Number(compatibility.exchange_rate), 16_000)
    assert.equal(Number(compatibility.target_cbm), 12.5)
    assert.equal(compatibility.purchase_number, `BATCH/${batchNumber}`)
  })

  test('a duplicate batch number rolls back and leaves no orphan compatibility row', async ({
    client,
    assert,
  }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const batchNumber = `TEST-BATCH-DUP-${suffix}`
    createdBatchNumbers.push(batchNumber)

    const first = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({ batchNumber, purchaseType: PurchaseType.local })

    first.assertStatus(201)

    const second = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({ batchNumber, purchaseType: PurchaseType.local })

    second.assertStatus(409)

    const batches = await db.from('purchase_batches').where('batch_number', batchNumber)
    const compatibilityRows = await db.from('purchases').where('batch_number', batchNumber)

    assert.lengthOf(batches, 1)
    assert.lengthOf(compatibilityRows, 1)
    assert.equal(compatibilityRows[0].id, batches[0].id)
  })

  test('batch number is required', async ({ client, assert }) => {
    const response = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({ purchaseType: PurchaseType.local })

    response.assertStatus(422)
    assert.equal(response.body().messages[0].field, 'batchNumber')
  })

  test('import batches require at least one country', async ({ client }) => {
    const response = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        batchNumber: `TEST-BATCH-NOCOUNTRY-${crypto.randomUUID().slice(0, 8)}`,
        purchaseType: PurchaseType.import,
      })

    response.assertStatus(422)
  })

  test('visited country codes are uppercased and deduplicated', async ({ client, assert }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const batchNumber = `TEST-BATCH-COUNTRIES-${suffix}`
    createdBatchNumbers.push(batchNumber)

    const response = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        batchNumber,
        purchaseType: PurchaseType.import,
        countries: ['chn', ' CHN ', 'vnm'],
      })

    response.assertStatus(201)
    assert.deepEqual(response.body().countries, ['CHN', 'VNM'])
  })

  test('main warehouse staff cannot create a batch', async ({ client }) => {
    const response = await client
      .post('/api/purchase-batches')
      .loginAs(staffUser)
      .withCsrfToken()
      .json({ purchaseType: PurchaseType.local })

    response.assertStatus(403)
  })

  test('procurement can update and delete a batch that has no purchases', async ({
    client,
    assert,
  }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const batchNumber = `TEST-BATCH-EDIT-${suffix}`
    createdBatchNumbers.push(batchNumber)

    const created = await client
      .post('/api/purchase-batches')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({ batchNumber, purchaseType: PurchaseType.local, targetCbm: 1 })

    created.assertStatus(201)

    const updated = await client
      .put(`/api/purchase-batches/${created.body().id}`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        batchNumber: `${batchNumber}-UPD`,
        purchaseType: PurchaseType.import,
        countries: ['CHN'],
        targetCbm: 9.5,
      })

    updated.assertStatus(200)
    createdBatchNumbers.push(`${batchNumber}-UPD`)

    const mirror = await db.from('purchases').where('id', created.body().id).firstOrFail()
    assert.equal(mirror.batch_number, `${batchNumber}-UPD`)
    assert.equal(mirror.purchase_type, PurchaseType.import)
    assert.equal(mirror.country, 'CHN')
    assert.equal(Number(mirror.target_cbm), 9.5)
    const updatedBatch = await db
      .from('purchase_batches')
      .where('id', created.body().id)
      .firstOrFail()
    assert.deepEqual(updatedBatch.countries, ['CHN'])

    const deleted = await client
      .delete(`/api/purchase-batches/${created.body().id}`)
      .loginAs(procurementUser)
      .withCsrfToken()

    deleted.assertStatus(204)

    const batch = await db.from('purchase_batches').where('id', created.body().id).first()
    const compatibility = await db.from('purchases').where('id', created.body().id).first()
    assert.isNull(batch)
    assert.isNull(compatibility)
  })
})
