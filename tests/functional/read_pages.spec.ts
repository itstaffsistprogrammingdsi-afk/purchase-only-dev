import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { UserRole } from '#types/enums'

test.group('Purchase detail and control pages', (group) => {
  let superadmin: User
  let batchId: string
  const runIds: string[] = []

  group.setup(async () => {
    const suffix = crypto.randomUUID().slice(0, 8)
    superadmin = await User.create({
      username: `ops-${suffix}`,
      password: 'local-test-password',
      fullName: 'Operations',
      role: UserRole.superadmin,
    })
    const batch = await db.from('purchase_batches').select('id').firstOrFail()
    batchId = batch.id
  })

  group.teardown(async () => {
    for (const runId of runIds) {
      await db.from('purchase_audit_events').where('resource_id', runId).delete()
      await db.from('purchase_reconciliation_runs').where('id', runId).delete()
    }
    await db.from('users').where('id', superadmin.id).delete()
  })

  test('purchase detail returns monitoring data for a batch', async ({ client, assert }) => {
    const response = await client.get(`/api/purchases/${batchId}`).loginAs(superadmin)
    response.assertStatus(200)
    assert.equal(response.body().purchase.id, batchId)
    assert.properties(response.body().monitoring, {
      orderedQty: 'number',
      receivedQty: 'number',
      remainingQty: 'number',
      storedQty: 'number',
    })
    assert.isArray(response.body().details)
    assert.isArray(response.body().auditEvents)
  })

  test('marking code and audit endpoints are readable', async ({ client, assert }) => {
    const markingCodes = await client.get('/api/marking-codes').loginAs(superadmin)
    markingCodes.assertStatus(200)
    assert.isArray(markingCodes.body())

    const audit = await client.get('/api/audit-events').loginAs(superadmin)
    audit.assertStatus(200)
    assert.isArray(audit.body())

    const facets = await client.get('/api/audit-events/facets').loginAs(superadmin)
    facets.assertStatus(200)
    assert.isArray(facets.body().actions)
    assert.isArray(facets.body().resourceTypes)

    const searched = await client.get('/api/audit-events?search=purchase').loginAs(superadmin)
    searched.assertStatus(200)
    assert.isArray(searched.body())
  })

  test('new pages render for an authorized user', async ({ client }) => {
    for (const path of [
      `/purchase-batches/${batchId}`,
      '/marking-codes',
      '/purchase-tracking',
      '/purchasing/offline',
      '/audit-events',
      '/reconciliation',
    ]) {
      const response = await client.get(path).loginAs(superadmin)
      response.assertStatus(200)
    }
  })

  test('offline shell assets are publicly served', async ({ client, assert }) => {
    const serviceWorker = await client.get('/offline-sw.js')
    serviceWorker.assertStatus(200)
    assert.include(serviceWorker.header('content-type') ?? '', 'javascript')

    const manifest = await client.get('/offline.webmanifest')
    manifest.assertStatus(200)
    assert.include(manifest.header('content-type') ?? '', 'json')

    const icon = await client.get('/offline-icon-192.png')
    icon.assertStatus(200)
    assert.include(icon.header('content-type') ?? '', 'image/png')
  })

  test('reconciliation run completes and can be read back', async ({ client, assert }) => {
    const created = await client
      .post('/api/reconciliation/runs')
      .loginAs(superadmin)
      .withCsrfToken()

    created.assertStatus(201)
    const runId = created.body().id
    runIds.push(runId)
    assert.equal(created.body().status, 'completed')

    const detail = await client.get(`/api/reconciliation/runs/${runId}`).loginAs(superadmin)
    detail.assertStatus(200)
    assert.equal(detail.body().id, runId)
    assert.isArray(detail.body().exceptions)
  })
})
