import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'

/**
 * Read-only master data endpoints used by purchase forms and the master data
 * browser. Purchase App never writes these tables; the existing master owner
 * remains the source of truth. Divisions, product types, units, and warehouses
 * are the exception and live in their own controllers because the Purchase App
 * owns those lists.
 */
export default class MasterDataController {
  private limit = 2000

  async products({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const withImages = request.input('include') === 'images'
    const query = db
      .from('products')
      .select(
        'id',
        'code',
        'name',
        'trade_name',
        'description',
        'allocation',
        'unit_id',
        'category_id',
        'type_id',
        'length_cm',
        'width_cm',
        'height_cm',
        'cbm_per_unit',
        'weight_kg',
        'shape',
        'color',
        'base_price',
        'branch_pickup_price'
      )
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (withImages) {
      query.select(
        db.raw(
          `(select 'uploads/products/' || regexp_replace(path, '^.*/', '')
            from images
            where owner_type = 'product' and owner_id = products.id and role = 'front'
            limit 1) as front_image_path`
        ),
        db.raw(
          `(select 'uploads/products/' || regexp_replace(path, '^.*/', '')
            from images
            where owner_type = 'product' and owner_id = products.id and role = 'side'
            limit 1) as side_image_path`
        )
      )
    }

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('name', `%${search}%`)
          .orWhereILike('code', `%${search}%`)
          .orWhereILike('trade_name', `%${search}%`)
      )
    }

    return response.ok(await query)
  }

  async suppliers({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('suppliers')
      .select('id', 'code', 'name', 'description', 'address', 'city', 'currency')
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (search) query.whereILike('name', `%${search}%`)

    return response.ok(await query)
  }

  async categories({ response }: HttpContext) {
    return response.ok(
      await db
        .from('product_categories')
        .select('id', 'code', 'name')
        .orderBy('name', 'asc')
        .limit(this.limit)
    )
  }
}
