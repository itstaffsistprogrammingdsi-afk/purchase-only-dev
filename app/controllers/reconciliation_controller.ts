import type { HttpContext } from '@adonisjs/core/http'
import ReconciliationPolicy from '#policies/reconciliation_policy'
import ReconciliationService from '#services/reconciliation_service'

export default class ReconciliationController {
  async index({ bouncer, response }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('view')
    return response.ok(await ReconciliationService.listRuns())
  }

  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('view')
    return response.ok(await ReconciliationService.runDetail(params.id))
  }

  async run({ bouncer, response, auth }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('run')
    const run = await ReconciliationService.run(auth.user!)
    return response.created(run)
  }

  async acknowledge({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('acknowledge')
    const exception = await ReconciliationService.acknowledge(auth.user!, params.exceptionId)
    return response.ok(exception)
  }

  async resolve({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(ReconciliationPolicy).authorize('acknowledge')
    const exception = await ReconciliationService.resolve(
      auth.user!,
      params.exceptionId,
      request.input('notes')
    )
    return response.ok(exception)
  }
}
