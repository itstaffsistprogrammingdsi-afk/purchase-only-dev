import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { PurchaseRequestStatus, UserRole } from '#types/enums'

test.group('Purchase request workflow', (group) => {
  let branchUser: User
  let otherBranchUser: User
  let supervisorUser: User
  let procurementUser: User
  let warehouseId: string
  let divisionId: string
  let productId: string
  let secondProductId: string
  const createdIds: string[] = []

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    const password = 'local-test-password'

    branchUser = await User.create({
      username: `pr-branch-${suffix}`,
      password,
      fullName: 'Branch',
      role: UserRole.branch_warehouse_staff,
    })
    otherBranchUser = await User.create({
      username: `pr-branch-other-${suffix}`,
      password,
      fullName: 'Other Branch',
      role: UserRole.branch_warehouse_staff,
    })
    supervisorUser = await User.create({
      username: `pr-spv-${suffix}`,
      password,
      fullName: 'Supervisor',
      role: UserRole.main_warehouse_supervisor,
    })
    procurementUser = await User.create({
      username: `pr-proc-${suffix}`,
      password,
      fullName: 'Procurement',
      role: UserRole.procurement,
    })

    const warehouse = await db.from('warehouses').select('id').firstOrFail()
    const division = await db.from('divisions').select('id').firstOrFail()
    const product = await db.from('products').select('id').firstOrFail()
    warehouseId = warehouse.id
    divisionId = division.id
    productId = product.id

    secondProductId = crypto.randomUUID()
    await db.table('products').insert({
      id: secondProductId,
      name: `CI Second Product ${suffix}`,
      code: `CI-2-${suffix}`,
    })
  })

  group.teardown(async () => {
    const requests = await db
      .from('purchase_requests')
      .whereIn('requested_by', [branchUser.id, otherBranchUser.id])
      .select('id')
    const ids = requests.map((request) => request.id)

    if (ids.length > 0) {
      await db.from('purchase_audit_events').whereIn('resource_id', ids).delete()
      await db.from('purchase_request_items').whereIn('purchase_request_id', ids).delete()
      await db.from('purchase_requests').whereIn('id', ids).delete()
    }

    await db.from('products').where('id', secondProductId).delete()
    await db
      .from('users')
      .whereIn('id', [branchUser.id, otherBranchUser.id, supervisorUser.id, procurementUser.id])
      .delete()
  })

  async function createDraftWithItems(
    client: any,
    user: User,
    items: { productId: string; requestedQty: number }[]
  ) {
    const response = await client
      .post('/api/purchase-requests')
      .loginAs(user)
      .withCsrfToken()
      .json({
        requesterWarehouseId: warehouseId,
        sourceWarehouseId: warehouseId,
        requesterDivisionId: divisionId,
        notes: 'Butuh segera',
        items,
      })

    response.assertStatus(201)
    createdIds.push(response.body().id)
    return response.body()
  }

  async function createDraft(client: any, user: User) {
    return createDraftWithItems(client, user, [{ productId, requestedQty: 5 }])
  }

  test('create draft stores header and items', async ({ client, assert }) => {
    const created = await createDraft(client, branchUser)

    assert.equal(created.status, PurchaseRequestStatus.draft)
    assert.equal(created.requestedBy, branchUser.id)
    assert.match(created.requestNumber, /^PR\//)

    const items = await db.from('purchase_request_items').where('purchase_request_id', created.id)
    assert.lengthOf(items, 1)
    assert.equal(Number(items[0].requested_qty), 5)
    assert.equal(Number(items[0].approved_qty), 0)
  })

  test('submit then approve fills approver and approved quantity', async ({ client, assert }) => {
    const created = await createDraft(client, branchUser)

    const submitted = await client
      .post(`/api/purchase-requests/${created.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})
    submitted.assertStatus(200)
    assert.equal(submitted.body().status, PurchaseRequestStatus.submitted)

    const approved = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({})
    approved.assertStatus(200)
    assert.equal(approved.body().status, PurchaseRequestStatus.approved)
    assert.equal(approved.body().approvedBy, supervisorUser.id)
    assert.isNotNull(approved.body().approvedAt)

    const items = await db.from('purchase_request_items').where('purchase_request_id', created.id)
    assert.equal(Number(items[0].approved_qty), Number(items[0].requested_qty))
  })

  test('approves per-item quantities within requested limits', async ({ client, assert }) => {
    const created = await createDraftWithItems(client, branchUser, [
      { productId, requestedQty: 5 },
      { productId: secondProductId, requestedQty: 3 },
    ])

    await client
      .post(`/api/purchase-requests/${created.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})

    const items = await db
      .from('purchase_request_items')
      .where('purchase_request_id', created.id)
      .select('id', 'product_id')
    const first = items.find((item) => item.product_id === productId)
    const second = items.find((item) => item.product_id === secondProductId)
    assert.isDefined(first)
    assert.isDefined(second)

    const approved = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({
        items: [
          { id: first!.id, approvedQty: 2 },
          { id: second!.id, approvedQty: 3 },
        ],
      })
    approved.assertStatus(200)
    assert.equal(approved.body().status, PurchaseRequestStatus.approved)

    const stored = await db.from('purchase_request_items').where('purchase_request_id', created.id)
    const approvedFirst = stored.find((item) => item.product_id === productId)
    const approvedSecond = stored.find((item) => item.product_id === secondProductId)
    assert.equal(Number(approvedFirst!.approved_qty), 2)
    assert.equal(Number(approvedSecond!.approved_qty), 3)
  })

  test('rejects invalid approved quantity payloads', async ({ client, assert }) => {
    const created = await createDraft(client, branchUser)
    await client
      .post(`/api/purchase-requests/${created.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})

    const item = await db
      .from('purchase_request_items')
      .where('purchase_request_id', created.id)
      .firstOrFail()

    const overRequested = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ items: [{ id: item.id, approvedQty: 6 }] })
    overRequested.assertStatus(422)

    const allZero = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ items: [{ id: item.id, approvedQty: 0 }] })
    allZero.assertStatus(422)

    const empty = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ items: [] })
    empty.assertStatus(422)

    const unknownItem = await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ items: [{ id: crypto.randomUUID(), approvedQty: 1 }] })
    unknownItem.assertStatus(422)

    const stored = await db.from('purchase_requests').where('id', created.id).firstOrFail()
    assert.equal(stored.status, PurchaseRequestStatus.submitted)
  })

  test('an approved request can no longer be edited', async ({ client }) => {
    const created = await createDraft(client, branchUser)

    await client
      .post(`/api/purchase-requests/${created.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})
    await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({})

    const response = await client
      .put(`/api/purchase-requests/${created.id}`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({
        requesterWarehouseId: warehouseId,
        sourceWarehouseId: warehouseId,
        requesterDivisionId: divisionId,
        items: [{ productId, requestedQty: 99 }],
      })

    response.assertStatus(409)
  })

  test('reject and cancel record status and audit events', async ({ client, assert }) => {
    const rejected = await createDraft(client, branchUser)
    await client
      .post(`/api/purchase-requests/${rejected.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})

    const rejectResponse = await client
      .post(`/api/purchase-requests/${rejected.id}/reject`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({ notes: 'Tidak sesuai kebutuhan' })
    rejectResponse.assertStatus(200)
    assert.equal(rejectResponse.body().status, PurchaseRequestStatus.rejected)

    const cancelled = await createDraft(client, branchUser)
    const cancelResponse = await client
      .post(`/api/purchase-requests/${cancelled.id}/cancel`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})
    cancelResponse.assertStatus(200)
    assert.equal(cancelResponse.body().status, PurchaseRequestStatus.cancelled)

    const audit = await db
      .from('purchase_audit_events')
      .where('resource_id', rejected.id)
      .where('action', 'purchase_request.rejected')
      .first()
    assert.isNotNull(audit)
  })

  test('branch staff only see their own requests', async ({ client, assert }) => {
    const own = await createDraft(client, branchUser)
    await createDraft(client, otherBranchUser)

    const list = await client.get('/api/purchase-requests').loginAs(branchUser)
    list.assertStatus(200)

    const ids = list.body().map((row: { id: string }) => row.id)
    assert.include(ids, own.id)
    assert.notInclude(ids, '00000000-0000-0000-0000-000000000000')

    const foreign = list
      .body()
      .find((row: { requestedBy: string }) => row.requestedBy === otherBranchUser.id)
    assert.isUndefined(foreign)
  })

  test('procurement can list fulfillable approved items but not create requests', async ({
    client,
    assert,
  }) => {
    const created = await createDraft(client, branchUser)
    await client
      .post(`/api/purchase-requests/${created.id}/submit`)
      .loginAs(branchUser)
      .withCsrfToken()
      .json({})
    await client
      .post(`/api/purchase-requests/${created.id}/approve`)
      .loginAs(supervisorUser)
      .withCsrfToken()
      .json({})

    const fulfillable = await client
      .get('/api/purchase-requests/items/fulfillable')
      .loginAs(procurementUser)
    fulfillable.assertStatus(200)

    const ids = fulfillable
      .body()
      .map((row: { purchaseRequestId: string }) => row.purchaseRequestId)
    assert.include(ids, created.id)

    const forbidden = await client
      .post('/api/purchase-requests')
      .loginAs(procurementUser)
      .withCsrfToken()
      .json({
        requesterWarehouseId: warehouseId,
        sourceWarehouseId: warehouseId,
        requesterDivisionId: divisionId,
        items: [{ productId, requestedQty: 1 }],
      })
    forbidden.assertStatus(403)
  })

  test('superadmin can delete a draft request but not an approved one', async ({
    client,
    assert,
  }) => {
    const superadmin = await User.create({
      username: `pr-super-${crypto.randomUUID().slice(0, 8)}`,
      password: 'local-test-password',
      fullName: 'Superadmin',
      role: UserRole.superadmin,
    })

    try {
      const draft = await createDraft(client, branchUser)
      const deleted = await client
        .delete(`/api/purchase-requests/${draft.id}`)
        .loginAs(superadmin)
        .withCsrfToken()
      deleted.assertStatus(204)

      const stored = await db.from('purchase_requests').where('id', draft.id).first()
      assert.isNull(stored)

      const approved = await createDraft(client, branchUser)
      await client
        .post(`/api/purchase-requests/${approved.id}/submit`)
        .loginAs(branchUser)
        .withCsrfToken()
        .json({})
      await client
        .post(`/api/purchase-requests/${approved.id}/approve`)
        .loginAs(supervisorUser)
        .withCsrfToken()
        .json({})

      const rejected = await client
        .delete(`/api/purchase-requests/${approved.id}`)
        .loginAs(superadmin)
        .withCsrfToken()
      rejected.assertStatus(409)
    } finally {
      await db.from('users').where('id', superadmin.id).delete()
    }
  })
})
