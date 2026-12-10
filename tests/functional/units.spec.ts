import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Unit master data', (group) => {
  let superadmin: User
  let procurement: User
  let suffix: string
  const unitIds: string[] = []
  const productIds: string[] = []

  group.setup(async () => {
    suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `unit-super-${suffix}`,
      password,
      fullName: 'Super Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `unit-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })
  })

  group.teardown(async () => {
    if (productIds.length > 0) {
      await db.from('products').whereIn('id', productIds).delete()
    }

    if (unitIds.length > 0) {
      await db
        .from('purchase_audit_events')
        .where('resource_type', 'unit')
        .whereIn('resource_id', unitIds)
        .delete()
      await db.from('product_units').whereIn('id', unitIds).delete()
    }

    await db.from('users').whereIn('id', [superadmin.id, procurement.id]).delete()
  })

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      name: `Satuan Test ${suffix}`,
      description: 'Dibuat oleh functional test',
      ...overrides,
    }
  }

  async function createUnit(client: any, overrides: Record<string, unknown> = {}) {
    const response = await client
      .post('/api/master/units')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload(overrides))

    response.assertStatus(201)
    unitIds.push(response.body().id)
    return response.body()
  }

  test('superadmin creates a unit and it is listed with its description', async ({
    client,
    assert,
  }) => {
    const created = await createUnit(client, { name: `Satuan Alpha ${suffix}` })

    assert.equal(created.name, `Satuan Alpha ${suffix}`)

    const listed = await client.get('/api/master/units').loginAs(superadmin)
    listed.assertStatus(200)

    const row = listed.body().find((item: { id: string }) => item.id === created.id)
    assert.exists(row)
    assert.equal(row.description, 'Dibuat oleh functional test')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'unit.created')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.actor_user_id, superadmin.id)
  })

  test('superadmin updates a unit', async ({ client, assert }) => {
    const created = await createUnit(client, { name: `Satuan Lama ${suffix}` })

    const response = await client
      .put(`/api/master/units/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()
      .json({
        name: `Satuan Baru ${suffix}`,
        description: 'Deskripsi baru',
      })

    response.assertStatus(200)
    assert.equal(response.body().name, `Satuan Baru ${suffix}`)

    const stored = await db.from('product_units').where('id', created.id).firstOrFail()
    assert.equal(stored.name, `Satuan Baru ${suffix}`)
    assert.equal(stored.description, 'Deskripsi baru')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'unit.updated')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.old_values.name, `Satuan Lama ${suffix}`)
    assert.equal(audit.new_values.name, `Satuan Baru ${suffix}`)
  })

  test('unit names must be unique', async ({ client }) => {
    await createUnit(client, { name: `Satuan Unik ${suffix}` })

    const response = await client
      .post('/api/master/units')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload({ name: `satuan unik ${suffix}` }))

    response.assertStatus(409)
  })

  test('non-superadmin cannot mutate units', async ({ client }) => {
    const created = await createUnit(client, { name: `Satuan Forbidden ${suffix}` })

    const createResponse = await client
      .post('/api/master/units')
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ name: `Satuan Ditolak ${suffix}` }))
    createResponse.assertStatus(403)

    const updateResponse = await client
      .put(`/api/master/units/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ name: `Satuan Diubah ${suffix}` }))
    updateResponse.assertStatus(403)

    const deleteResponse = await client
      .delete(`/api/master/units/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
    deleteResponse.assertStatus(403)
  })

  test('a unit that is still referenced cannot be deleted', async ({ client, assert }) => {
    const created = await createUnit(client, { name: `Satuan Dipakai ${suffix}` })

    const product = await db
      .table('products')
      .insert({ name: `Produk Satuan Test ${suffix}`, unit_id: created.id })
      .returning('id')
    productIds.push(product[0].id)

    const response = await client
      .delete(`/api/master/units/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(409)

    const stored = await db.from('product_units').where('id', created.id).first()
    assert.exists(stored)
  })

  test('an unused unit can be deleted', async ({ client, assert }) => {
    const created = await createUnit(client, { name: `Satuan Bebas ${suffix}` })

    const response = await client
      .delete(`/api/master/units/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(204)

    const stored = await db.from('product_units').where('id', created.id).first()
    assert.notExists(stored)
  })
})
