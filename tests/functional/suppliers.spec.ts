import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Supplier quick create', (group) => {
  let superadmin: User
  let procurement: User
  let staff: User
  const supplierIds: string[] = []

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `supplier-admin-${suffix}`,
      password,
      fullName: 'Supplier Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `supplier-proc-${suffix}`,
      password,
      fullName: 'Supplier Procurement',
      role: UserRole.procurement,
    })
    staff = await User.create({
      username: `supplier-staff-${suffix}`,
      password,
      fullName: 'Supplier Staff',
      role: UserRole.main_warehouse_staff,
    })
  })

  group.teardown(async () => {
    if (supplierIds.length > 0) {
      await db.from('purchase_audit_events').whereIn('resource_id', supplierIds).delete()
      await db.from('suppliers').whereIn('id', supplierIds).delete()
    }

    await db.from('users').whereIn('id', [superadmin.id, procurement.id, staff.id]).delete()
  })

  test('procurement can add a supplier with a generated code', async ({ client, assert }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const response = await client
      .post('/api/master/suppliers')
      .loginAs(procurement)
      .withCsrfToken()
      .json({ name: `Toko Baru ${suffix}`, city: 'Bandung' })

    response.assertStatus(201)
    const supplier = response.body()
    supplierIds.push(supplier.id)

    assert.equal(supplier.name, `Toko Baru ${suffix}`)
    assert.equal(supplier.city, 'Bandung')
    assert.match(supplier.code, /^SUP-[A-Z0-9]{6}$/)

    const listed = await client.get('/api/master/suppliers').loginAs(procurement)
    listed.assertStatus(200)
    assert.exists(listed.body().find((row: { id: string }) => row.id === supplier.id))

    const audit = await db
      .from('purchase_audit_events')
      .where('resource_id', supplier.id)
      .where('action', 'supplier.created')
      .first()
    assert.exists(audit)
  })

  test('an explicit supplier code must be unique', async ({ client }) => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const code = `SUP-DUP-${suffix}`

    const first = await client
      .post('/api/master/suppliers')
      .loginAs(superadmin)
      .withCsrfToken()
      .json({ name: `Toko Pertama ${suffix}`, code })
    first.assertStatus(201)
    supplierIds.push(first.body().id)

    const second = await client
      .post('/api/master/suppliers')
      .loginAs(superadmin)
      .withCsrfToken()
      .json({ name: `Toko Kedua ${suffix}`, code: code.toLowerCase() })

    second.assertStatus(409)
  })

  test('warehouse staff cannot add a supplier', async ({ client }) => {
    const response = await client
      .post('/api/master/suppliers')
      .loginAs(staff)
      .withCsrfToken()
      .json({ name: 'Toko Terlarang' })

    response.assertStatus(403)
  })

  test('the supplier endpoint requires authentication', async ({ client }) => {
    const response = await client
      .post('/api/master/suppliers')
      .withCsrfToken()
      .json({ name: 'Toko Anonim' })
    response.assertStatus(401)
  })
})
