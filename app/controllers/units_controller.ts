import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import MasterDataPolicy from '#policies/master_data_policy'
import UnitService from '#services/unit_service'
import { createUnitValidator, updateUnitValidator } from '#validators/unit'

export default class UnitsController {
  private limit = 500

  async index({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('product_units')
      .select('id', 'name', 'description')
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (search) {
      query.where((builder) =>
        builder.whereILike('name', `%${search}%`).orWhereILike('description', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async store({ request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('create')
    const payload = await request.validateUsing(createUnitValidator)
    const unit = await UnitService.create(auth.user!, payload)
    return response.created(unit)
  }

  async update({ params, request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('edit')
    const payload = await request.validateUsing(updateUnitValidator)
    const unit = await UnitService.update(auth.user!, params.id, payload)
    return response.ok(unit)
  }

  async destroy({ params, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('delete')
    await UnitService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
