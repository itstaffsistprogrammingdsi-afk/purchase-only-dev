import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'

/**
 * Read-only master data endpoints used by purchase forms. Purchase App never
 * writes these tables; the existing master owner remains the source of truth.
 */
export default class MasterDataController {
  async products({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('products')
      .select('id', 'code', 'name', 'unit_id', 'category_id', 'cbm_per_unit')
      .orderBy('name', 'asc')
      .limit(50)

    if (search)
      query.where((builder) =>
        builder.whereILike('name', `%${search}%`).orWhereILike('code', `%${search}%`)
      )

    return response.ok(await query)
  }

  async suppliers({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('suppliers')
      .select('id', 'code', 'name', 'currency')
      .orderBy('name', 'asc')
      .limit(50)

    if (search) query.whereILike('name', `%${search}%`)

    return response.ok(await query)
  }

  async warehouses({ response }: HttpContext) {
    return response.ok(
      await db.from('warehouses').select('id', 'code', 'name', 'type').orderBy('name', 'asc')
    )
  }

  async divisions({ response }: HttpContext) {
    return response.ok(
      await db.from('divisions').select('id', 'code', 'name').orderBy('name', 'asc')
    )
  }
}
