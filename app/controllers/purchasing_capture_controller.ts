import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import PurchasePolicy from '#policies/purchase_policy'
import CapturePhotoService from '#services/capture_photo_service'
import PurchasingCaptureService, {
  PurchasingCaptureError,
} from '#services/purchasing_capture_service'
import PurchasingCaptureSubmitService from '#services/purchasing_capture_submit_service'

type RawRow = Record<string, unknown>

const SUPPLIER_LIMIT = 2000
const PRODUCT_LIMIT = 5000
const VARIANT_LIMIT = 20000
const BATCH_LIMIT = 200

function text(value: unknown) {
  return value === null || value === undefined ? null : String(value)
}

function requiredText(value: unknown) {
  return value === null || value === undefined ? '' : String(value)
}

function numeric(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function iso(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

/**
 * Read model for the field purchasing PWA. It returns only master data and the
 * current user's capture rows, never another user's drafts. The client keeps
 * this snapshot in IndexedDB so it can start a visit without a network.
 */
export default class PurchasingCaptureController {
  async bootstrap({ auth, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')

    const user = auth.user!
    const captureReady = await this.hasCaptureTables()

    const [
      supplierRows,
      productRows,
      variantRows,
      batchRows,
      warehouseRows,
      divisionRows,
      categoryRows,
      typeRows,
      unitRows,
    ] = await Promise.all([
      db
        .from('suppliers')
        .select('id', 'code', 'name', 'city', 'currency', 'updated_at')
        .orderBy('name', 'asc')
        .limit(SUPPLIER_LIMIT) as Promise<RawRow[]>,
      db
        .from('products')
        .select(
          'id',
          'code',
          'name',
          'trade_name',
          'category_id',
          'type_id',
          'unit_id',
          'cbm_per_unit',
          'length_cm',
          'width_cm',
          'height_cm',
          'diameter_cm',
          'shape',
          'updated_at',
          db.raw(
            `coalesce(
              (select 'uploads/products/' || regexp_replace(path, '^.*/', '')
                from images
                where owner_type = 'product' and owner_id = products.id and role = 'front'
                limit 1),
              (select '/api/purchasing/capture/photos/' || cp.id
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
          )
        )
        .orderBy('name', 'asc')
        .limit(PRODUCT_LIMIT) as Promise<RawRow[]>,
      db
        .from('product_variants')
        .select('id', 'product_id', 'name', 'code', 'updated_at')
        .orderBy('name', 'asc')
        .limit(VARIANT_LIMIT) as Promise<RawRow[]>,
      db
        .from('purchase_batches')
        .select(
          'id',
          'batch_number',
          'purchase_type',
          'country',
          'countries',
          'departure_date',
          'exchange_rate',
          'updated_at'
        )
        .orderBy('created_at', 'desc')
        .limit(BATCH_LIMIT) as Promise<RawRow[]>,
      db
        .from('warehouses')
        .select('id', 'code', 'name', 'type', 'location', 'updated_at')
        .orderBy('name', 'asc') as Promise<RawRow[]>,
      db
        .from('divisions')
        .select('id', 'code', 'name', 'updated_at')
        .orderBy('name', 'asc') as Promise<RawRow[]>,
      db
        .from('product_categories')
        .select('id', 'code', 'name', 'updated_at')
        .orderBy('name', 'asc') as Promise<RawRow[]>,
      db
        .from('product_types')
        .select('id', 'code', 'name', 'updated_at')
        .orderBy('name', 'asc') as Promise<RawRow[]>,
      db.from('product_units').select('id', 'name', 'updated_at').orderBy('name', 'asc') as Promise<
        RawRow[]
      >,
    ])

    const capture = captureReady
      ? await this.loadCapture(user.id)
      : { visits: [], items: [], photos: [], measurements: [], references: [] }

    const masters = {
      suppliers: supplierRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        city: text(row.city),
        currency: text(row.currency),
        updatedAt: iso(row.updated_at),
      })),
      products: productRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        tradeName: text(row.trade_name),
        categoryId: text(row.category_id),
        typeId: text(row.type_id),
        unitId: text(row.unit_id),
        cbmPerUnit: numeric(row.cbm_per_unit),
        lengthCm: numeric(row.length_cm),
        widthCm: numeric(row.width_cm),
        heightCm: numeric(row.height_cm),
        diameterCm: numeric(row.diameter_cm),
        shape: text(row.shape),
        imageUrl: text(row.front_image_path),
        updatedAt: iso(row.updated_at),
      })),
      variants: variantRows.map((row) => ({
        id: requiredText(row.id),
        productId: requiredText(row.product_id),
        name: requiredText(row.name),
        code: text(row.code),
        updatedAt: iso(row.updated_at),
      })),
      batches: batchRows.map((row) => ({
        id: requiredText(row.id),
        batchNumber: requiredText(row.batch_number),
        purchaseType: requiredText(row.purchase_type),
        country: text(row.country),
        countries: Array.isArray(row.countries) ? row.countries.map(String) : [],
        departureDate: iso(row.departure_date),
        exchangeRate: numeric(row.exchange_rate),
        updatedAt: iso(row.updated_at),
      })),
      warehouses: warehouseRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        type: text(row.type),
        location: text(row.location),
        updatedAt: iso(row.updated_at),
      })),
      divisions: divisionRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        updatedAt: iso(row.updated_at),
      })),
      categories: categoryRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        updatedAt: iso(row.updated_at),
      })),
      types: typeRows.map((row) => ({
        id: requiredText(row.id),
        code: text(row.code),
        name: requiredText(row.name),
        updatedAt: iso(row.updated_at),
      })),
      units: unitRows.map((row) => ({
        id: requiredText(row.id),
        name: requiredText(row.name),
        updatedAt: iso(row.updated_at),
      })),
    }

    return response.ok({
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      },
      serverTime: new Date().toISOString(),
      captureTablesReady: captureReady,
      limits: {
        suppliers: SUPPLIER_LIMIT,
        products: PRODUCT_LIMIT,
        batches: BATCH_LIMIT,
      },
      truncated: {
        suppliers: supplierRows.length >= SUPPLIER_LIMIT,
        products: productRows.length >= PRODUCT_LIMIT,
        batches: batchRows.length >= BATCH_LIMIT,
      },
      masters,
      capture,
      counts: {
        suppliers: masters.suppliers.length,
        products: masters.products.length,
        variants: masters.variants.length,
        batches: masters.batches.length,
        visits: capture.visits.length,
        items: capture.items.length,
        photos: capture.photos.length,
      },
    })
  }

  async visit({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')
    const visit = await PurchasingCaptureService.upsertVisit(auth.user!, params.id, request.all())
    return response.ok(visit)
  }

  async item({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')
    const item = await PurchasingCaptureService.upsertItem(auth.user!, params.id, request.all())
    return response.ok(item)
  }

  async measurement({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')
    const measurement = await PurchasingCaptureService.upsertMeasurement(
      auth.user!,
      params.id,
      request.all()
    )
    return response.ok(measurement)
  }

  async photo({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')

    const file = request.file('file', {
      size: '8mb',
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })
    if (!file) throw new PurchasingCaptureError('File foto wajib diunggah.')
    if (!file.isValid) {
      throw new PurchasingCaptureError(file.errors[0]?.message ?? 'File foto tidak valid.')
    }

    const photoId = String(request.input('id', ''))
    const photo = await PurchasingCaptureService.uploadPhoto(
      auth.user!,
      params.id,
      params.side,
      photoId,
      file
    )
    return response.ok(photo)
  }

  async submit({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageFieldPurchase')
    const resumeInput = request.input('resume')
    const result = await PurchasingCaptureSubmitService.submitVisit(auth.user!, params.id, {
      clientMutationId: String(request.input('clientMutationId', '')),
      deviceId: request.input('deviceId'),
      fieldFinalizedAt: request.input('fieldFinalizedAt'),
      version: request.input('version'),
      resume: resumeInput === true || resumeInput === 'true',
    })
    return response.ok(result)
  }

  async showPhoto({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewFieldPurchase')

    const photo = await PurchasingCaptureService.photoForViewer(params.id)
    const absolutePath = CapturePhotoService.absolutePath(photo.path)
    const fileStat = await stat(absolutePath).catch(() => null)
    if (!fileStat?.isFile()) {
      throw new PurchasingCaptureError('File foto tidak ditemukan.', 404)
    }

    const contentType = CapturePhotoService.mimeType(absolutePath)
    if (!contentType) {
      throw new PurchasingCaptureError('Tipe foto tidak didukung.')
    }

    response.header('Content-Type', contentType)
    response.header('Cache-Control', 'private, max-age=60')
    return response.stream(createReadStream(absolutePath), () => ['Gambar tidak dapat dibaca', 500])
  }

  private async hasCaptureTables() {
    const result = await db.rawQuery<{ rows: { ready: boolean }[] }>(`
      SELECT to_regclass('public.purchasing_capture_visits') IS NOT NULL AS ready
    `)
    return Boolean(result.rows[0]?.ready)
  }

  private async loadCapture(userId: string) {
    const [visitRows, itemRows, photoRows, measurementRows, referenceRows] = await Promise.all([
      db
        .from('purchasing_capture_visits')
        .select(
          'id',
          'name',
          'supplier_id',
          'supplier_name',
          'purchase_batch_id',
          'batch_number',
          'supplier_invoice_number',
          'invoice_date',
          'currency',
          'exchange_rate',
          'warehouse_id',
          'warehouse_name',
          'division_id',
          'division_name',
          'notes',
          'version',
          'updated_at'
        )
        .where('user_id', userId)
        .orderBy('updated_at', 'desc') as Promise<RawRow[]>,
      db
        .from('purchasing_capture_items as i')
        .join('purchasing_capture_visits as v', 'v.id', 'i.visit_id')
        .where('v.user_id', userId)
        .select('i.*') as Promise<RawRow[]>,
      db
        .from('purchasing_capture_photos as p')
        .join('purchasing_capture_items as i', 'i.id', 'p.item_id')
        .join('purchasing_capture_visits as v', 'v.id', 'i.visit_id')
        .where('v.user_id', userId)
        .select('p.*') as Promise<RawRow[]>,
      db
        .from('purchasing_capture_measurements as m')
        .join('purchasing_capture_items as i', 'i.id', 'm.item_id')
        .join('purchasing_capture_visits as v', 'v.id', 'i.visit_id')
        .where('v.user_id', userId)
        .select('m.*') as Promise<RawRow[]>,
      db
        .from('purchasing_capture_references')
        .select('id', 'name', 'width_mm', 'height_mm', 'verified', 'updated_at')
        .where('user_id', userId)
        .orderBy('name', 'asc') as Promise<RawRow[]>,
    ])

    return {
      visits: visitRows.map((row) => ({
        id: requiredText(row.id),
        name: requiredText(row.name),
        supplierId: text(row.supplier_id),
        supplierName: text(row.supplier_name),
        purchaseBatchId: text(row.purchase_batch_id),
        batchNumber: text(row.batch_number),
        supplierInvoiceNumber: text(row.supplier_invoice_number),
        invoiceDate: iso(row.invoice_date),
        currency: text(row.currency),
        exchangeRate: numeric(row.exchange_rate),
        warehouseId: text(row.warehouse_id),
        warehouseName: text(row.warehouse_name),
        divisionId: text(row.division_id),
        divisionName: text(row.division_name),
        notes: text(row.notes),
        version: numeric(row.version),
        updatedAt: iso(row.updated_at),
      })),
      items: itemRows.map((row) => ({
        id: requiredText(row.id),
        visitId: requiredText(row.visit_id),
        name: requiredText(row.name),
        code: text(row.code),
        productId: text(row.product_id),
        variantId: text(row.variant_id),
        variantName: text(row.variant_label),
        variantCode: text(row.variant_code),
        variantGroup: text(row.variant_group),
        categoryId: text(row.category_id),
        typeId: text(row.type_id),
        typeName: text(row.type_name),
        unit: text(row.unit),
        qty: numeric(row.qty),
        pricePerUnit: numeric(row.price_per_unit),
        lengthMm: numeric(row.length_mm),
        widthMm: numeric(row.width_mm),
        heightMm: numeric(row.height_mm),
        diameterMm: numeric(row.diameter_mm),
        shape: text(row.shape),
        measureMethod: text(row.measure_method) || 'photo',
        currency: text(row.currency),
        notes: text(row.notes),
        version: numeric(row.version),
        updatedAt: iso(row.updated_at),
      })),
      photos: photoRows.map((row) => ({
        id: requiredText(row.id),
        itemId: requiredText(row.item_id),
        side: requiredText(row.side),
        path: requiredText(row.path),
        sha256: requiredText(row.sha256),
        updatedAt: iso(row.updated_at),
      })),
      measurements: measurementRows.map((row) => ({
        id: requiredText(row.id),
        itemId: requiredText(row.item_id),
        photoId: text(row.photo_id),
        kind: requiredText(row.kind),
        label: text(row.label),
        measuredMm: numeric(row.measured_mm),
        correctedMm: numeric(row.corrected_mm),
        quality: requiredText(row.quality),
        method: requiredText(row.method),
        version: numeric(row.version),
        updatedAt: iso(row.updated_at),
      })),
      references: referenceRows.map((row) => ({
        id: requiredText(row.id),
        name: requiredText(row.name),
        widthMm: numeric(row.width_mm),
        heightMm: numeric(row.height_mm),
        verified: Boolean(row.verified),
        updatedAt: iso(row.updated_at),
      })),
    }
  }
}
