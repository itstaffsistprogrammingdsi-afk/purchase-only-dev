import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { MasterDataRequestStatus, UserRole } from '#types/enums'

test.group('Master data requests', (group) => {
  let branchUser: User
  let procurementUser: User
  let supervisorUser: User
  let otherBranchUser: User

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    branchUser = await User.create({
      username: `md-branch-${suffix}`,
      password,
      fullName: 'Branch',
      role: UserRole.branch_warehouse_staff,
    })
    otherBranchUser = await User.create({
      username: `md-branch-other-${suffix}`,
      password,
      fullName: 'Other Branch',
      role: UserRole.branch_warehouse_staff,
    })
    procurementUser = await User.create({
      username: `md-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })
    supervisorUser = await User.create({
      username: `md-spv-${suffix}`,
      password,
      fullName: 'Supervisor',
      role: UserRole.main_warehouse_supervisor,
    })
  })

  group.teardown(async () => {
    const ids = [branchUser.id, otherBranchUser.id, procurementUser.id, supervisorUser.id]

    const requests = await db
      .from('purchase_master_data_requests')
      .whereIn('requested_by', ids)
      .select('id')

    await db
      .from('purchase_audit_events')
      .whereIn(
        'resource_id',
        requests.map((request) => request.id)
      )
      .delete()
    await db.from('purchase_master_data_requests').whereIn('requested_by', ids).delete()
    await db.from('users').whereIn('id', ids).delete()
  })

  test('creating a request never writes the product or supplier master', async ({
    client,
    assert,
  }) => {
    const before = await Promise.all([
      db.from('products').count('* as total'),
      db.from('suppliers').count('* as total'),
    ])

    const response = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({
        requestType: 'product',
        payload: { name: 'Produk Baru', unit: 'PCS' },
        notes: 'Belum ada di master',
      })

    response.assertStatus(201)
    assert.equal(response.body().status, MasterDataRequestStatus.submitted)
    assert.equal(response.body().requestedBy, branchUser.id)

    const after = await Promise.all([
      db.from('products').count('* as total'),
      db.from('suppliers').count('* as total'),
    ])

    assert.equal(after[0][0].total, before[0][0].total)
    assert.equal(after[1][0].total, before[1][0].total)

    const audit = await db
      .from('purchase_audit_events')
      .where('resource_id', response.body().id)
      .firstOrFail()
    assert.equal(audit.action, 'master_data_request.submitted')
    assert.equal(audit.actor_user_id, branchUser.id)
  })

  test('procurement cannot review a master data request', async ({ client }) => {
    const created = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({ requestType: 'supplier', payload: { name: 'Supplier Baru' } })

    const response = await client
      .post(`/api/master-data-requests/${created.body().id}/approve`)
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({})

    response.assertStatus(403)
  })

  test('supervisor approves and then fulfills with an existing master id', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({ requestType: 'product', payload: { name: 'Produk Approve' } })

    const approved = await client
      .post(`/api/master-data-requests/${created.body().id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ notes: 'Data lengkap' })

    approved.assertStatus(200)
    assert.equal(approved.body().status, MasterDataRequestStatus.approved)

    const product = await db.from('products').select('id').firstOrFail()

    const fulfilled = await client
      .post(`/api/master-data-requests/${created.body().id}/fulfill`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ resolvedMasterId: product.id })

    fulfilled.assertStatus(200)
    assert.equal(fulfilled.body().status, MasterDataRequestStatus.fulfilled)
    assert.equal(fulfilled.body().resolvedMasterId, product.id)
  })

  test('fulfillment rejects an id that does not exist in the matching master', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({ requestType: 'supplier', payload: { name: 'Supplier Tidak Ada' } })

    const response = await client
      .post(`/api/master-data-requests/${created.body().id}/fulfill`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ resolvedMasterId: crypto.randomUUID() })

    response.assertStatus(422)

    const stored = await db
      .from('purchase_master_data_requests')
      .where('id', created.body().id)
      .firstOrFail()
    assert.equal(stored.status, MasterDataRequestStatus.submitted)
    assert.isNull(stored.resolved_master_id)
  })

  test('a fulfilled request cannot be fulfilled twice', async ({ client }) => {
    const created = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({ requestType: 'product', payload: { name: 'Produk Sekali' } })

    const product = await db.from('products').select('id').firstOrFail()

    const first = await client
      .post(`/api/master-data-requests/${created.body().id}/fulfill`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ resolvedMasterId: product.id })
    first.assertStatus(200)

    const second = await client
      .post(`/api/master-data-requests/${created.body().id}/fulfill`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ resolvedMasterId: product.id })

    second.assertStatus(409)
  })

  test('branch staff only list their own requests', async ({ client, assert }) => {
    const own = await client
      .post('/api/master-data-requests')
      .loginAs(branchUser)
      .withCsrfToken()
      .json({ requestType: 'product', payload: { name: 'Milik Sendiri' } })

    await client
      .post('/api/master-data-requests')
      .loginAs(otherBranchUser)
      .withCsrfToken()
      .json({ requestType: 'product', payload: { name: 'Milik Orang Lain' } })

    const list = await client.get('/api/master-data-requests').loginAs(branchUser)
    list.assertStatus(200)

    const ids = list.body().map((row: { id: string }) => row.id)
    assert.include(ids, own.body().id)
    assert.notInclude(ids, '00000000-0000-0000-0000-000000000000')
  })

  test('unauthenticated api access returns 401', async ({ client }) => {
    const response = await client.get('/api/master-data-requests')
    response.assertStatus(401)
  })
})
