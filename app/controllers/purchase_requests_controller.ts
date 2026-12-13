import type { HttpContext } from '@adonisjs/core/http'
import PurchaseRequestPolicy from '#policies/purchase_request_policy'
import PurchaseRequestService from '#services/purchase_request_service'
import {
  approvePurchaseRequestValidator,
  createPurchaseRequestValidator,
  rejectPurchaseRequestValidator,
  updatePurchaseRequestValidator,
} from '#validators/purchase_request'

export default class PurchaseRequestsController {
  async index({ bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('view')
    const requests = await PurchaseRequestService.list(auth.user!)
    return response.ok(requests)
  }

  async show({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('view')
    const request = await PurchaseRequestService.findScoped(auth.user!, params.id)
    return response.ok(request)
  }

  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('create')
    const payload = await request.validateUsing(createPurchaseRequestValidator)
    const created = await PurchaseRequestService.create(auth.user!, payload)
    return response.created(created)
  }

  async update({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('edit')
    const payload = await request.validateUsing(updatePurchaseRequestValidator)
    const updated = await PurchaseRequestService.update(auth.user!, params.id, payload)
    return response.ok(updated)
  }

  async submit({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('edit')
    const updated = await PurchaseRequestService.submit(auth.user!, params.id)
    return response.ok(updated)
  }

  async approve({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('approve')
    const payload = await request.validateUsing(approvePurchaseRequestValidator)
    const updated = await PurchaseRequestService.approve(auth.user!, params.id, payload)
    return response.ok(updated)
  }

  async reject({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('approve')
    const payload = await request.validateUsing(rejectPurchaseRequestValidator)
    const updated = await PurchaseRequestService.reject(auth.user!, params.id, payload.notes)
    return response.ok(updated)
  }

  async cancel({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('edit')
    const updated = await PurchaseRequestService.cancel(auth.user!, params.id)
    return response.ok(updated)
  }

  async destroy({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('edit')
    await PurchaseRequestService.delete(auth.user!, params.id)
    return response.noContent()
  }

  async fulfillable({ bouncer, response }: HttpContext) {
    await bouncer.with(PurchaseRequestPolicy).authorize('fulfillableItems')
    const items = await PurchaseRequestService.fulfillableItems()
    return response.ok(items)
  }
}
