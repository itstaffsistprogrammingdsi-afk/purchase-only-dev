import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Warehouse master data', (group) => {
  let superadmin: User
  let procurement: User
  let divisionId: string
  let suffix: string
  const warehouseIds: string[] = []
  const requestIds: string[] = []

  group.setup(async () => {
    suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `wh-super-${suffix}`,
      password,
      fullName: 'Super Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `wh-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })

    const division = await db
      .table('divisions')
      .insert({
        name: `Divisi Gudang Test ${suffix}`,
        code: `DIV-WH-${suffix}`,
      })
      .returning('id')
    divisionId = division[0].id
  })

  group.teardown(async () => {
    if (requestIds.length > 0) {
      await db.from('purchase_requests').whereIn('id', requestIds).delete()
    }

    if (warehouseIds.length > 0) {
      await db
        .from('purchase_audit_events')
        .where('resource_type', 'warehouse')
        .whereIn('resource_id', warehouseIds)
        .delete()
      await db.from('warehouses').whereIn('id', warehouseIds).delete()
    }

    if (divisionId) {
      await db.from('divisions').where('id', divisionId).delete()
    }

    await db.from('users').whereIn('id', [superadmin.id, procurement.id]).delete()
  })

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      name: `Gudang Test ${suffix}`,
      code: `WH-${suffix}`,
      type: 'branch',
      location: 'Lantai 1',
      description: 'Dibuat oleh functional test',
      ...overrides,
    }
  }

  async function createWarehouse(client: any, overrides: Record<string, unknown> = {}) {
    const response = await client
      .post('/api/master/warehouses')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload(overrides))

    response.assertStatus(201)
    warehouseIds.push(response.body().id)
    return response.body()
  }

  test('superadmin creates a warehouse and it is listed with description and location', async ({
    client,
    assert,
  }) => {
    const created = await createWarehouse(client, { name: 'Gudang Alpha', code: `ALPHA-${suffix}` })

    assert.equal(created.name, 'Gudang Alpha')
    assert.equal(created.code, `ALPHA-${suffix}`)
    assert.equal(created.type, 'branch')

    const listed = await client.get('/api/master/warehouses').loginAs(superadmin)
    listed.assertStatus(200)

    const row = listed.body().find((item: { id: string }) => item.id === created.id)
    assert.exists(row)
    assert.equal(row.description, 'Dibuat oleh functional test')
    assert.equal(row.location, 'Lantai 1')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'warehouse.created')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.actor_user_id, superadmin.id)
  })

  test('superadmin updates a warehouse', async ({ client, assert }) => {
    const created = await createWarehouse(client, { name: 'Gudang Lama', code: `OLD-${suffix}` })

    const response = await client
      .put(`/api/master/warehouses/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()
      .json({
        name: 'Gudang Baru',
        code: `NEW-${suffix}`,
        type: 'main',
        location: 'Lantai 2',
        description: 'Deskripsi baru',
      })

    response.assertStatus(200)
    assert.equal(response.body().name, 'Gudang Baru')
    assert.equal(response.body().code, `NEW-${suffix}`)
    assert.equal(response.body().type, 'main')

    const stored = await db.from('warehouses').where('id', created.id).firstOrFail()
    assert.equal(stored.name, 'Gudang Baru')
    assert.equal(stored.location, 'Lantai 2')
    assert.equal(stored.description, 'Deskripsi baru')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'warehouse.updated')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.old_values.name, 'Gudang Lama')
    assert.equal(audit.new_values.name, 'Gudang Baru')
  })

  test('warehouse codes must be unique', async ({ client }) => {
    await createWarehouse(client, { code: `DUP-${suffix}` })

    const response = await client
      .post('/api/master/warehouses')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload({ name: 'Duplikat', code: `dup-${suffix}` }))

    response.assertStatus(409)
  })

  test('warehouse type must be main or branch', async ({ client }) => {
    const response = await client
      .post('/api/master/warehouses')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload({ type: 'store' }))

    response.assertStatus(422)
  })

  test('non-superadmin cannot mutate warehouses', async ({ client }) => {
    const created = await createWarehouse(client)

    const createResponse = await client
      .post('/api/master/warehouses')
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ code: `FORBIDDEN-${suffix}` }))
    createResponse.assertStatus(403)

    const updateResponse = await client
      .put(`/api/master/warehouses/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ name: 'Diubah' }))
    updateResponse.assertStatus(403)

    const deleteResponse = await client
      .delete(`/api/master/warehouses/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
    deleteResponse.assertStatus(403)
  })

  test('a warehouse that is still referenced cannot be deleted', async ({ client, assert }) => {
    const created = await createWarehouse(client, { code: `USED-${suffix}` })

    const request = await db
      .table('purchase_requests')
      .insert({
        request_number: `TEST-WH-${suffix}`,
        requester_warehouse_id: created.id,
        source_warehouse_id: created.id,
        requester_division_id: divisionId,
        status: 'draft',
        requested_by: superadmin.id,
      })
      .returning('id')
    requestIds.push(request[0].id)

    const response = await client
      .delete(`/api/master/warehouses/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(409)

    const stored = await db.from('warehouses').where('id', created.id).first()
    assert.exists(stored)
  })

  test('an unused warehouse can be deleted', async ({ client, assert }) => {
    const created = await createWarehouse(client, { code: `UNUSED-${suffix}` })

    const response = await client
      .delete(`/api/master/warehouses/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(204)

    const stored = await db.from('warehouses').where('id', created.id).first()
    assert.notExists(stored)
  })
})
