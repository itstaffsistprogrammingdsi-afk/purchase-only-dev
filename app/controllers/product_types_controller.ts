import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import MasterDataPolicy from '#policies/master_data_policy'
import ProductTypeService from '#services/product_type_service'
import { createProductTypeValidator, updateProductTypeValidator } from '#validators/product_type'

export default class ProductTypesController {
  private limit = 500

  async index({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('product_types')
      .select('id', 'code', 'name', 'description')
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (search) {
      query.where((builder) =>
        builder.whereILike('name', `%${search}%`).orWhereILike('code', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async store({ request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('create')
    const payload = await request.validateUsing(createProductTypeValidator)
    const productType = await ProductTypeService.create(auth.user!, payload)
    return response.created(productType)
  }

  async update({ params, request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('edit')
    const payload = await request.validateUsing(updateProductTypeValidator)
    const productType = await ProductTypeService.update(auth.user!, params.id, payload)
    return response.ok(productType)
  }

  async destroy({ params, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('delete')
    await ProductTypeService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
