import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import PurchasePolicy from '#policies/purchase_policy'

type RawRow = Record<string, unknown>

const SUPPLIER_LIMIT = 2000
const PRODUCT_LIMIT = 5000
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
          'updated_at'
        )
        .orderBy('name', 'asc')
        .limit(PRODUCT_LIMIT) as Promise<RawRow[]>,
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
        batches: masters.batches.length,
        visits: capture.visits.length,
        items: capture.items.length,
        photos: capture.photos.length,
      },
    })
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
