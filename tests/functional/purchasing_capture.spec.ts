import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Field purchasing bootstrap', (group) => {
  let superadmin: User
  let procurement: User
  let staff: User
  let visitId: string

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `field-admin-${suffix}`,
      password,
      fullName: 'Field Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `field-proc-${suffix}`,
      password,
      fullName: 'Field Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `field-staff-${suffix}`,
      password,
      fullName: 'Field Staff',
      role: UserRole.main_warehouse_staff,
    })

    visitId = crypto.randomUUID()
    await db.table('purchasing_capture_visits').insert({
      id: visitId,
      user_id: superadmin.id,
      name: 'Kunjungan milik superadmin',
      version: 1,
      created_at: new Date(),
      updated_at: new Date(),
    })
  })

  group.teardown(async () => {
    await db.from('purchasing_capture_visits').where('id', visitId).delete()
    await db.from('users').whereIn('id', [superadmin.id, procurement.id, staff.id]).delete()
  })

  test('requires an authenticated session', async ({ client }) => {
    const response = await client.get('/api/purchasing/capture/bootstrap')
    response.assertStatus(401)
  })

  test('procurement receives masters without another user capture rows', async ({
    client,
    assert,
  }) => {
    const response = await client.get('/api/purchasing/capture/bootstrap').loginAs(procurement)

    response.assertStatus(200)
    const body = response.body()

    assert.equal(body.user.id, procurement.id)
    assert.equal(body.user.role, UserRole.procurement)
    assert.isTrue(body.captureTablesReady)
    assert.isArray(body.masters.suppliers)
    assert.isArray(body.masters.products)
    assert.isArray(body.masters.variants)
    assert.isArray(body.masters.batches)
    assert.isArray(body.masters.warehouses)
    assert.isArray(body.masters.divisions)
    assert.isArray(body.masters.categories)
    assert.isArray(body.masters.types)
    assert.isArray(body.masters.units)
    assert.isArray(body.capture.visits)
    assert.isArray(body.capture.items)
    assert.isArray(body.capture.photos)
    assert.isArray(body.capture.measurements)
    assert.isArray(body.capture.references)
    assert.notInclude(
      body.capture.visits.map((visit: { id: string }) => visit.id),
      visitId
    )
    assert.equal(body.counts.visits, 0)
    assert.equal(body.counts.variants, body.masters.variants.length)
  })

  test('superadmin receives their own capture rows', async ({ client, assert }) => {
    const response = await client.get('/api/purchasing/capture/bootstrap').loginAs(superadmin)

    response.assertStatus(200)
    const body = response.body()

    assert.include(
      body.capture.visits.map((visit: { id: string }) => visit.id),
      visitId
    )
    assert.equal(body.counts.visits, 1)
  })

  test('warehouse staff cannot open the field bootstrap', async ({ client }) => {
    const response = await client.get('/api/purchasing/capture/bootstrap').loginAs(staff)
    response.assertStatus(403)
  })
})
