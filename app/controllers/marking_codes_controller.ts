import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import MarkingCode from '#models/marking_code'
import MarkingCodeService from '#services/marking_code_service'
import { createMarkingCodeValidator } from '#validators/marking_code'

export default class MarkingCodesController {
  async index({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')

    const search = String(request.input('search', '')).trim()
    const limit = Math.min(Number(request.input('limit', 250)) || 250, 500)
    const query = MarkingCode.query()
      .preload('supplier')
      .preload('purchase')
      .preload('details', (details) => details.preload('product'))
      .orderBy('createdAt', 'desc')
      .limit(limit)

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('code', `%${search}%`)
          .orWhereILike('purchaseBatch', `%${search}%`)
          .orWhereILike('supplierCode', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async store({ request, auth, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageMarkingCode')
    const payload = await request.validateUsing(createMarkingCodeValidator)
    const markingCode = await MarkingCodeService.create(auth.user!, payload)
    return response.created(markingCode)
  }
}
