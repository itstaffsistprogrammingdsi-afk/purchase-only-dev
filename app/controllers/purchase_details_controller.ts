import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseDetailService from '#services/purchase_detail_service'

export default class PurchaseDetailsController {
  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('view')
    const detail = await PurchaseDetailService.detail(params.id)
    return response.ok(detail)
  }
}
