import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Division master data', (group) => {
  let superadmin: User
  let procurement: User
  let warehouseId: string
  let suffix: string
  const divisionIds: string[] = []
  const requestIds: string[] = []

  group.setup(async () => {
    suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    superadmin = await User.create({
      username: `div-super-${suffix}`,
      password,
      fullName: 'Super Admin',
      role: UserRole.superadmin,
    })
    procurement = await User.create({
      username: `div-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })

    const warehouse = await db.from('warehouses').select('id').firstOrFail()
    warehouseId = warehouse.id
  })

  group.teardown(async () => {
    if (requestIds.length > 0) {
      await db.from('purchase_requests').whereIn('id', requestIds).delete()
    }

    if (divisionIds.length > 0) {
      await db
        .from('purchase_audit_events')
        .where('resource_type', 'division')
        .whereIn('resource_id', divisionIds)
        .delete()
      await db.from('divisions').whereIn('id', divisionIds).delete()
    }

    await db.from('users').whereIn('id', [superadmin.id, procurement.id]).delete()
  })

  function payload(overrides: Record<string, unknown> = {}) {
    return {
      name: `Divisi Test ${suffix}`,
      code: `DIV-${suffix}`,
      description: 'Dibuat oleh functional test',
      ...overrides,
    }
  }

  async function createDivision(client: any, overrides: Record<string, unknown> = {}) {
    const response = await client
      .post('/api/master/divisions')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload(overrides))

    response.assertStatus(201)
    divisionIds.push(response.body().id)
    return response.body()
  }

  test('superadmin creates a division and it is listed in the master endpoint', async ({
    client,
    assert,
  }) => {
    const created = await createDivision(client, { name: 'Divisi Alpha', code: `ALPHA-${suffix}` })

    assert.equal(created.name, 'Divisi Alpha')
    assert.equal(created.code, `ALPHA-${suffix}`)

    const listed = await client.get('/api/master/divisions').loginAs(superadmin)
    listed.assertStatus(200)

    const row = listed.body().find((item: { id: string }) => item.id === created.id)
    assert.exists(row)
    assert.equal(row.description, 'Dibuat oleh functional test')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'division.created')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.actor_user_id, superadmin.id)
  })

  test('superadmin updates a division', async ({ client, assert }) => {
    const created = await createDivision(client, { name: 'Divisi Lama', code: `OLD-${suffix}` })

    const response = await client
      .put(`/api/master/divisions/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()
      .json({
        name: 'Divisi Baru',
        code: `NEW-${suffix}`,
        description: 'Deskripsi baru',
      })

    response.assertStatus(200)
    assert.equal(response.body().name, 'Divisi Baru')
    assert.equal(response.body().code, `NEW-${suffix}`)

    const stored = await db.from('divisions').where('id', created.id).firstOrFail()
    assert.equal(stored.name, 'Divisi Baru')
    assert.equal(stored.description, 'Deskripsi baru')

    const audit = await db
      .from('purchase_audit_events')
      .where('action', 'division.updated')
      .where('resource_id', created.id)
      .firstOrFail()
    assert.equal(audit.old_values.name, 'Divisi Lama')
    assert.equal(audit.new_values.name, 'Divisi Baru')
  })

  test('division codes must be unique', async ({ client }) => {
    await createDivision(client, { code: `DUP-${suffix}` })

    const response = await client
      .post('/api/master/divisions')
      .loginAs(superadmin)
      .withCsrfToken()
      .json(payload({ name: 'Duplikat', code: `dup-${suffix}` }))

    response.assertStatus(409)
  })

  test('non-superadmin cannot mutate divisions', async ({ client }) => {
    const created = await createDivision(client)

    const createResponse = await client
      .post('/api/master/divisions')
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ code: `FORBIDDEN-${suffix}` }))
    createResponse.assertStatus(403)

    const updateResponse = await client
      .put(`/api/master/divisions/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
      .json(payload({ name: 'Diubah' }))
    updateResponse.assertStatus(403)

    const deleteResponse = await client
      .delete(`/api/master/divisions/${created.id}`)
      .loginAs(procurement)
      .withCsrfToken()
    deleteResponse.assertStatus(403)
  })

  test('a division that is still referenced cannot be deleted', async ({ client, assert }) => {
    const created = await createDivision(client, { code: `USED-${suffix}` })

    const request = await db
      .table('purchase_requests')
      .insert({
        request_number: `TEST-DIV-${suffix}`,
        requester_warehouse_id: warehouseId,
        source_warehouse_id: warehouseId,
        requester_division_id: created.id,
        status: 'draft',
        requested_by: superadmin.id,
      })
      .returning('id')
    requestIds.push(request[0].id)

    const response = await client
      .delete(`/api/master/divisions/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(409)

    const stored = await db.from('divisions').where('id', created.id).first()
    assert.exists(stored)
  })

  test('an unused division can be deleted', async ({ client, assert }) => {
    const created = await createDivision(client, { code: `UNUSED-${suffix}` })

    const response = await client
      .delete(`/api/master/divisions/${created.id}`)
      .loginAs(superadmin)
      .withCsrfToken()

    response.assertStatus(204)

    const stored = await db.from('divisions').where('id', created.id).first()
    assert.notExists(stored)
  })
})
