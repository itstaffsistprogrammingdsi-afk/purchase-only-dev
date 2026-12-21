import type { HttpContext } from '@adonisjs/core/http'
import PurchasePolicy from '#policies/purchase_policy'
import ProductService from '#services/product_service'
import { createProductValidator, createProductVariantValidator } from '#validators/product'

export default class ProductsController {
  async store({ request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('create')
    const payload = await request.validateUsing(createProductValidator)
    return response.created(await ProductService.create(auth.user!, payload))
  }

  async variant({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('edit')
    const payload = await request.validateUsing(createProductVariantValidator)
    return response.created(
      await ProductService.createVariant(auth.user!, params.id, payload.name, payload.code)
    )
  }
}
