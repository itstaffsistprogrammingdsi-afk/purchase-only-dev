import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Product type master data', (group) => {
  let superadmin: User
  let procurement: User
  let suffix: string
  const typeIds: string[] = []
  const productIds: string[] = []

  group.setup(async () => {
    suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `type-super-${suffix}`,
      password,
      fullName: 'Super Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `type-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })
  })

  group.teardown(async () => {
    if (productIds.length > 0) {
      await db.from('products').whereIn('id', productIds).delete()
    }

    if (typeIds.length > 0) {
      await db
        .from('purchase_audit_events')
        .where('resource_type', 'product_type')
        .whereIn('resource_id', typeIds)
        .delete()
      await db.from('product_types').whereIn('id', typeIds).delete()
    }

    await db.from('users').whereIn('id', [superadmin.id, procurement.id]).delete()
  })

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      name: `Tipe Test ${suffix}`,
      code: `TYPE-${suffix}`,
      description: 'Dibuat oleh functional test',
      ...overrides,
    }
  }

  async function createType(client: any, overrides: Record<string, unknown> = {}) {
    const response = await client
      .post('/api/master/types')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload(overrides))

    response.assertStatus(201)
    typeIds.push(response.body().id)
    return response.body()
  }

  test('superadmin creates a product type and it is listed with its description', async ({
    client,
    assert,
  }) => {
    const created = await createType(client, { name: 'Tipe Alpha', code: `ALPHA-${suffix}` })

    assert.equal(created.name, 'Tipe Alpha')
    assert.equal(created.code, `ALPHA-${suffix}`)

    const listed = await client.get('/api/master/types').loginAs(superadmin)
    listed.assertStatus(200)

    const row = listed.body().find((item: { id: string }) => item.id === created.id)
    assert.exists(row)
    assert.equal(row.description, 'Dibuat oleh functional test')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'product_type.created')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.actor_user_id, superadmin.id)
  })

  test('superadmin updates a product type', async ({ client, assert }) => {
    const created = await createType(client, { name: 'Tipe Lama', code: `OLD-${suffix}` })

    const response = await client
      .put(`/api/master/types/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()
      .json({
        name: 'Tipe Baru',
        code: `NEW-${suffix}`,
        description: 'Deskripsi baru',
      })

    response.assertStatus(200)
    assert.equal(response.body().name, 'Tipe Baru')
    assert.equal(response.body().code, `NEW-${suffix}`)

    const stored = await db.from('product_types').where('id', created.id).firstOrFail()
    assert.equal(stored.name, 'Tipe Baru')
    assert.equal(stored.description, 'Deskripsi baru')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'product_type.updated')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.old_values.name, 'Tipe Lama')
    assert.equal(audit.new_values.name, 'Tipe Baru')
  })

  test('product type codes must be unique', async ({ client }) => {
    await createType(client, { code: `DUP-${suffix}` })

    const response = await client
      .post('/api/master/types')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload({ name: 'Duplikat', code: `dup-${suffix}` }))

    response.assertStatus(409)
  })

  test('non-superadmin cannot mutate product types', async ({ client }) => {
    const created = await createType(client)

    const createResponse = await client
      .post('/api/master/types')
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ code: `FORBIDDEN-${suffix}` }))
    createResponse.assertStatus(403)

    const updateResponse = await client
      .put(`/api/master/types/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ name: 'Diubah' }))
    updateResponse.assertStatus(403)

    const deleteResponse = await client
      .delete(`/api/master/types/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
    deleteResponse.assertStatus(403)
  })

  test('a product type that is still referenced cannot be deleted', async ({ client, assert }) => {
    const created = await createType(client, { code: `USED-${suffix}` })

    const product = await db
      .table('products')
      .insert({ name: `Produk Tipe Test ${suffix}`, type_id: created.id })
      .returning('id')
    productIds.push(product[0].id)

    const response = await client
      .delete(`/api/master/types/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(409)

    const stored = await db.from('product_types').where('id', created.id).first()
    assert.exists(stored)
  })

  test('an unused product type can be deleted', async ({ client, assert }) => {
    const created = await createType(client, { code: `UNUSED-${suffix}` })

    const response = await client
      .delete(`/api/master/types/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(204)

    const stored = await db.from('product_types').where('id', created.id).first()
    assert.notExists(stored)
  })
})
