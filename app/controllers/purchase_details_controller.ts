import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseDetailService from '#services/purchase_detail_service'
import { purchaseDetailMeasurementValidator } from '#validators/purchase_detail_measurement'

export default class PurchaseDetailsController {
  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    const detail = await PurchaseDetailService.detail(params.id)
    return response.ok(detail)
  }

  async measure({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('measureWarehouse')
    const payload = await request.validateUsing(purchaseDetailMeasurementValidator)
    const result = await PurchaseDetailService.recordWarehouseMeasurement(
      auth.user!,
      params.id,
      payload
    )
    return response.ok(result)
  }
}
