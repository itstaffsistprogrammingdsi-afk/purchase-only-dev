import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseTrackingService from '#services/purchase_tracking_service'
import { createMovementValidator, updateMovementValidator } from '#validators/purchase_tracking'

export default class PurchaseTrackingController {
  async index({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const result = await PurchaseTrackingService.list({
      search: String(request.input('search', '')),
      batch: String(request.input('batch', '')),
      locationId: String(request.input('locationId', '')),
      limit: Number(request.input('limit', 500)) || 500,
    })

    return response.ok(result)
  }

  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')
    const payload = await request.validateUsing(createMovementValidator)
    const files = request.files('files', {
      size: '10mb',
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })
    const movement = await PurchaseTrackingService.create(auth.user!, payload, files)
    return response.created(movement)
  }

  async update({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')
    const payload = await request.validateUsing(updateMovementValidator)
    const files = request.files('files', {
      size: '10mb',
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })
    const movement = await PurchaseTrackingService.update(
      auth.user!,
      params.id,
      {
        locationId: payload.locationId,
        date: payload.date,
        keepImageIds:
          payload.keepImageIds === undefined
            ? undefined
            : PurchaseTrackingService.parseImageIds(payload.keepImageIds),
      },
      files
    )
    return response.ok(movement)
  }

  async destroy({ params, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')
    await PurchaseTrackingService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
