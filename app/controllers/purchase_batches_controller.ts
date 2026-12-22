import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import CompatibilityBridgeService from '#services/compatibility_bridge_service'
import PurchaseBatch from '#models/purchase_batch'
import { createPurchaseBatchValidator } from '#validators/purchase_batch'

export default class PurchaseBatchesController {
  async index({ bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    const batches = await PurchaseBatch.query().orderBy('createdAt', 'desc').limit(100)
    return response.ok(batches)
  }

  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    const batch = await PurchaseBatch.query()
      .where('id', params.id)
      .preload('supplierPurchases')
      .firstOrFail()
    return response.ok(batch)
  }

  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('create')
    const payload = await request.validateUsing(createPurchaseBatchValidator)
    const batch = await CompatibilityBridgeService.createBatch(auth.user!, payload)
    return response.created(batch)
  }

  async update({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const payload = await request.validateUsing(createPurchaseBatchValidator)
    const batch = await CompatibilityBridgeService.updateBatch(auth.user!, params.id, payload)
    return response.ok(batch)
  }

  async destroy({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('delete')
    await CompatibilityBridgeService.deleteBatch(auth.user!, params.id)
    return response.noContent()
  }
}
