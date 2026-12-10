import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseAuditEvent from '#models/purchase_audit_event'

export default class AuditEventsController {
  async index({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')

    const search = String(request.input('search', '')).trim()
    const action = String(request.input('action', '')).trim()
    const resourceType = String(request.input('resourceType', '')).trim()
    const resourceId = String(request.input('resourceId', '')).trim()
    const limit = Math.min(Number(request.input('limit', 300)) || 300, 500)

    const query = PurchaseAuditEvent.query()
      .preload('actor')
      .orderBy('createdAt', 'desc')
      .limit(limit)

    if (action) query.where('action', action)
    if (resourceType) query.where('resourceType', resourceType)
    if (resourceId) query.where('resourceId', resourceId)
    if (search) {
      query.where((builder) =>
        builder
          .whereILike('action', `%${search}%`)
          .orWhereILike('resourceType', `%${search}%`)
          .orWhereRaw('resource_id::text ILIKE ?', [`%${search}%`])
      )
    }

    return response.ok(await query)
  }

  async facets({ bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')

    const [actions, resourceTypes] = await Promise.all([
      PurchaseAuditEvent.query().select('action').groupBy('action').orderBy('action'),
      PurchaseAuditEvent.query()
        .select('resourceType')
        .groupBy('resourceType')
        .orderBy('resourceType'),
    ])

    return response.ok({
      actions: actions.map((row) => row.action),
      resourceTypes: resourceTypes.map((row) => row.resourceType),
    })
  }
}
