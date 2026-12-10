import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import MasterDataPolicy from '#policies/master_data_policy'
import DivisionService from '#services/division_service'
import { createDivisionValidator, updateDivisionValidator } from '#validators/division'

export default class DivisionsController {
  private limit = 500

  async index({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('divisions')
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
    const payload = await request.validateUsing(createDivisionValidator)
    const division = await DivisionService.create(auth.user!, payload)
    return response.created(division)
  }

  async update({ params, request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('edit')
    const payload = await request.validateUsing(updateDivisionValidator)
    const division = await DivisionService.update(auth.user!, params.id, payload)
    return response.ok(division)
  }

  async destroy({ params, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('delete')
    await DivisionService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
