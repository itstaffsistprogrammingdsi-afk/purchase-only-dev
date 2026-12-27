import type { HttpContext } from '@adonisjs/core/http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import db from '@adonisjs/lucid/services/db'
import CapturePhotoService from '#services/capture_photo_service'
import ProductImageSearchService from '#services/product_image_search_service'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
        'diameter_cm',
        'cbm_per_unit',
        'weight_kg',
        'shape',
        'color',
        'base_price',
        'branch_pickup_price'
      )
      .orderBy('name', 'asc')
      .limit(this.limit)

    query.select(
      db.raw(
        `(select coalesce(json_agg(json_build_object('id', pv.id, 'name', pv.name, 'code', pv.code) order by pv.name), '[]'::json)
          from product_variants pv where pv.product_id = products.id) as variants`
      )
    )

    if (withImages) {
      query.select(
        db.raw(
          `coalesce(
            (select 'uploads/products/' || regexp_replace(path, '^.*/', '')
              from images
              where owner_type = 'product' and owner_id = products.id and role = 'front'
              limit 1),
            (select '/api/master/products/photos/' || cp.id
              from purchasing_capture_photos cp
              join purchasing_capture_items ci on ci.id = cp.item_id
              where ci.product_id = products.id
                and cp.side in ('front', 'back', 'left', 'right', 'top', 'bottom')
              order by
                case cp.side
                  when 'front' then 0
                  when 'top' then 1
                  when 'left' then 2
                  when 'right' then 3
                  when 'back' then 4
                  when 'bottom' then 5
                  else 6
                end,
                cp.updated_at desc,
                cp.id desc
              limit 1)
          ) as front_image_path`
        ),
        db.raw(
          `coalesce(
            (select 'uploads/products/' || regexp_replace(path, '^.*/', '')
              from images
              where owner_type = 'product' and owner_id = products.id and role = 'side'
              limit 1),
            (select '/api/master/products/photos/' || cp.id
              from purchasing_capture_photos cp
              join purchasing_capture_items ci on ci.id = cp.item_id
              where ci.product_id = products.id
                and cp.side in ('right', 'left', 'back')
              order by
                case cp.side
                  when 'right' then 0
                  when 'left' then 1
                  else 2
                end,
                cp.updated_at desc,
                cp.id desc
              limit 1)
          ) as side_image_path`
        )
      )
    }

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('name', `%${search}%`)
          .orWhereILike('code', `%${search}%`)
          .orWhereILike('trade_name', `%${search}%`)
          .orWhereExists((variantQuery) =>
            variantQuery
              .from('product_variants')
              .whereRaw('product_variants.product_id = products.id')
              .where((variantSearch) =>
                variantSearch
                  .whereILike('product_variants.name', `%${search}%`)
                  .orWhereILike('product_variants.code', `%${search}%`)
              )
          )
      )
    }

    return response.ok(await query)
  }

  async productPhoto({ params, response }: HttpContext) {
    if (!UUID_PATTERN.test(String(params.id))) {
      return response.notFound({ error: 'Foto produk tidak ditemukan.' })
    }

    const photo = await db
      .from('purchasing_capture_photos as cp')
      .join('purchasing_capture_items as ci', 'ci.id', 'cp.item_id')
      .where('cp.id', params.id)
      .whereNotNull('ci.product_id')
      .select('cp.path')
      .first()

    if (!photo) {
      return response.notFound({ error: 'Foto produk tidak ditemukan.' })
    }

    let absolutePath: string
    try {
      absolutePath = CapturePhotoService.absolutePath(String(photo.path))
    } catch {
      return response.notFound({ error: 'File foto produk tidak valid.' })
    }

    const fileStat = await stat(absolutePath).catch(() => null)
    if (!fileStat?.isFile()) {
      return response.notFound({ error: 'File foto produk tidak ditemukan.' })
    }

    const contentType = CapturePhotoService.mimeType(absolutePath)
    if (!contentType) {
      return response.status(415).send({ error: 'Tipe foto produk tidak didukung.' })
    }

    response.header('Content-Type', contentType)
    response.header('Cache-Control', 'private, max-age=300')
    return response.stream(createReadStream(absolutePath), () => ['Gambar tidak dapat dibaca', 500])
  }

  async imageSearch({ request, response }: HttpContext) {
    const file = request.file('file', {
      size: '8mb',
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })
    if (!file) return response.unprocessableEntity({ message: 'File gambar wajib diunggah.' })
    if (!file.isValid || !file.tmpPath) {
      return response.unprocessableEntity({
        message: file.errors[0]?.message ?? 'File gambar tidak valid.',
      })
    }
    const { readFile } = await import('node:fs/promises')
    return response.ok(await ProductImageSearchService.search(await readFile(file.tmpPath)))
  }

  async suppliers({ request, response }: HttpContext) {
    const search = String(request.input('search', '')).trim()
    const query = db
      .from('suppliers')
      .select('id', 'code', 'name', 'description', 'address', 'city', 'currency')
      .orderBy('name', 'asc')
      .limit(this.limit)

    if (search) {
      query.where((builder) =>
        builder
          .whereILike('name', `%${search}%`)
          .orWhereILike('code', `%${search}%`)
          .orWhereILike('city', `%${search}%`)
      )
    }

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

  async locations({ response }: HttpContext) {
    return response.ok(
      await db
        .from('locations')
        .select('id', 'name', 'type', 'address', 'sort_order')
        .orderBy('sort_order', 'asc')
        .orderBy('name', 'asc')
        .limit(this.limit)
    )
  }

  async persons({ response }: HttpContext) {
    return response.ok(
      await db
        .from('persons')
        .select('id', 'name', 'category', 'description')
        .orderBy('name', 'asc')
        .limit(this.limit)
    )
  }

  async supplierContacts({ response }: HttpContext) {
    return response.ok(
      await db
        .from('supplier_contacts as sc')
        .join('suppliers as s', 's.id', 'sc.supplier_id')
        .select(
          'sc.id',
          'sc.name',
          'sc.phone',
          'sc.description',
          'sc.supplier_id',
          's.name as supplier_name'
        )
        .orderBy('s.name', 'asc')
        .orderBy('sc.name', 'asc')
        .limit(this.limit)
    )
  }

  async calculationTemplates({ response }: HttpContext) {
    return response.ok(
      await db
        .from('calculation_templates')
        .select('id', 'name', 'type', 'version', 'is_active', 'description')
        .orderBy('name', 'asc')
        .orderBy('version', 'desc')
        .limit(this.limit)
    )
  }

  async calculationItems({ response }: HttpContext) {
    return response.ok(
      await db
        .from('calculation_items as ci')
        .join('calculation_templates as ct', 'ct.id', 'ci.template_id')
        .leftJoin('calculation_templates as ref', 'ref.id', 'ci.template_ref_id')
        .leftJoin('calculation_items as parent', 'parent.id', 'ci.parent_id')
        .select(
          'ci.id',
          'ci.template_id',
          'ci.code',
          'ci.name',
          'ci.order_index',
          'ci.calc_type',
          'ci.operator',
          'ci.fixed_value',
          'ci.percentage_value',
          'ci.description',
          'ci.is_result',
          'ct.name as template_name',
          'parent.code as parent_code',
          'parent.name as parent_name',
          'ref.name as template_ref_name'
        )
        .orderBy('ct.name', 'asc')
        .orderBy('ci.order_index', 'asc')
        .limit(this.limit)
    )
  }

  async calculationOperands({ response }: HttpContext) {
    return response.ok(
      await db
        .from('calculation_operands as co')
        .leftJoin('calculation_items as ci', 'ci.id', 'co.item_id')
        .leftJoin('calculation_templates as ct', 'ct.id', 'ci.template_id')
        .leftJoin('calculation_items as ref', 'ref.id', 'co.operand_ref')
        .select(
          'co.id',
          'co.item_id',
          'co.position',
          'co.operand_type',
          'co.operand_ref',
          'co.fixed_value',
          'co.percentage_value',
          'ci.code as item_code',
          'ci.name as item_name',
          'ct.name as template_name',
          'ref.code as operand_ref_code',
          'ref.name as operand_ref_name'
        )
        .orderBy('ct.name', 'asc')
        .orderBy('ci.name', 'asc')
        .orderBy('co.position', 'asc')
        .limit(this.limit)
    )
  }
}
