import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import MasterDataPolicy from '#policies/master_data_policy'
import WarehouseService from '#services/warehouse_service'
import { createWarehouseValidator, updateWarehouseValidator } from '#validators/warehouse'

export default class WarehousesController {
  private limit = 500

  async index({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('warehouses')
      .select('id', 'code', 'name', 'type', 'location', 'description')
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('name', `%${search}%`)
          .orWhereILike('code', `%${search}%`)
          .orWhereILike('location', `%${search}%`)
          .orWhereILike('description', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async store({ request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('create')
    const payload = await request.validateUsing(createWarehouseValidator)
    const warehouse = await WarehouseService.create(auth.user!, payload)
    return response.created(warehouse)
  }

  async update({ params, request, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('edit')
    const payload = await request.validateUsing(updateWarehouseValidator)
    const warehouse = await WarehouseService.update(auth.user!, params.id, payload)
    return response.ok(warehouse)
  }

  async destroy({ params, response, bouncer, auth }: HttpContext) {
    await bouncer.with(MasterDataPolicy).authorize('delete')
    await WarehouseService.destroy(auth.user!, params.id)
    return response.noContent()
  }
}
