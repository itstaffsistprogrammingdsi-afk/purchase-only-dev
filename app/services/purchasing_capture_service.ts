import db from '@adonisjs/lucid/services/db'
import type { MultipartFile } from '@adonisjs/core/bodyparser'
import CapturePhotoService from '#services/capture_photo_service'
import type User from '#models/user'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SIDES = new Set(['front', 'back', 'left', 'right', 'top', 'bottom'])
const PURCHASE_TYPES = new Set(['import', 'local'])

type RawRow = Record<string, unknown>

export class PurchasingCaptureError extends Error {
  constructor(
    message: string,
    public status: number = 422,
    public current?: RawRow
  ) {
    super(message)
  }
}

function uuid(value: unknown, field: string) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new PurchasingCaptureError(`${field} tidak valid.`)
  }
  return value
}

function optionalUuid(value: unknown, field: string) {
  if (value === null || value === undefined || value === '') return null
  return uuid(value, field)
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function optionalText(value: unknown, max: number) {
  const result = text(value, max)
  return result || null
}

function number(value: unknown, fallback: number, field: string) {
  const parsed = Number(value ?? fallback)
  if (!Number.isFinite(parsed)) throw new PurchasingCaptureError(`${field} tidak valid.`)
  return parsed
}

function optionalNumber(value: unknown, field: string) {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new PurchasingCaptureError(`${field} tidak valid.`)
  }
  return parsed
}

function positiveInteger(value: unknown, field: string, fallback?: number) {
  const parsed = Number(value ?? fallback)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new PurchasingCaptureError(`${field} harus bilangan bulat lebih dari nol.`)
  }
  return parsed
}

function optionalDate(value: unknown, field: string) {
  if (value === null || value === undefined || value === '') return null
  const result = String(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    throw new PurchasingCaptureError(`${field} tidak valid.`)
  }
  return result
}

function dateOnly(value: unknown) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function iso(value: unknown) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

function countries(value: unknown) {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value
        .map((code) => String(code).trim().toUpperCase())
        .filter((code) => /^[A-Z]{3}$/.test(code))
    ),
  ]
}

function mapVisit(row: RawRow) {
  return {
    id: String(row.id),
    name: String(row.name),
    supplierId: row.supplier_id ? String(row.supplier_id) : null,
    supplierName: row.supplier_name ? String(row.supplier_name) : null,
    supplierCity: row.supplier_city ? String(row.supplier_city) : null,
    supplierAddress: row.supplier_address ? String(row.supplier_address) : null,
    supplierPhone: row.supplier_phone ? String(row.supplier_phone) : null,
    purchaseBatchId: row.purchase_batch_id ? String(row.purchase_batch_id) : null,
    batchNumber: row.batch_number ? String(row.batch_number) : null,
    purchaseType: row.purchase_type ? String(row.purchase_type) : 'local',
    countries: Array.isArray(row.countries) ? row.countries.map(String) : [],
    departureDate: dateOnly(row.departure_date),
    targetCbm:
      row.target_cbm === null || row.target_cbm === undefined ? null : Number(row.target_cbm),
    supplierInvoiceNumber: row.supplier_invoice_number ? String(row.supplier_invoice_number) : null,
    invoiceDate: dateOnly(row.invoice_date),
    dueDate: dateOnly(row.due_date),
    currency: row.currency ? String(row.currency) : 'IDR',
    exchangeRate:
      row.exchange_rate === null || row.exchange_rate === undefined
        ? null
        : Number(row.exchange_rate),
    warehouseId: row.warehouse_id ? String(row.warehouse_id) : null,
    warehouseName: row.warehouse_name ? String(row.warehouse_name) : null,
    divisionId: row.division_id ? String(row.division_id) : null,
    divisionName: row.division_name ? String(row.division_name) : null,
    notes: row.notes ? String(row.notes) : null,
    version: Number(row.version),
    updatedAt: iso(row.updated_at),
  }
}

function mapItem(row: RawRow) {
  return {
    id: String(row.id),
    visitId: String(row.visit_id),
    name: String(row.name),
    code: row.code ? String(row.code) : null,
    productId: row.product_id ? String(row.product_id) : null,
    productRef: row.product_ref ? String(row.product_ref) : null,
    categoryId: row.category_id ? String(row.category_id) : null,
    typeId: row.type_id ? String(row.type_id) : null,
    typeName: row.type_name ? String(row.type_name) : null,
    unit: row.unit ? String(row.unit) : null,
    tradeName: row.trade_name ? String(row.trade_name) : null,
    description: row.description ? String(row.description) : null,
    qty: Number(row.qty),
    pricePerUnit: Number(row.price_per_unit),
    currency: row.currency ? String(row.currency) : 'IDR',
    notes: row.notes ? String(row.notes) : null,
    lengthMm: row.length_mm === null || row.length_mm === undefined ? null : Number(row.length_mm),
    widthMm: row.width_mm === null || row.width_mm === undefined ? null : Number(row.width_mm),
    heightMm: row.height_mm === null || row.height_mm === undefined ? null : Number(row.height_mm),
    diameterMm:
      row.diameter_mm === null || row.diameter_mm === undefined ? null : Number(row.diameter_mm),
    targetWarehouseId: row.target_warehouse_id ? String(row.target_warehouse_id) : null,
    targetDivisionId: row.target_division_id ? String(row.target_division_id) : null,
    version: Number(row.version),
    updatedAt: iso(row.updated_at),
  }
}

function mapPhoto(row: RawRow) {
  return {
    id: String(row.id),
    itemId: String(row.item_id),
    side: String(row.side),
    path: String(row.path),
    sha256: String(row.sha256),
    updatedAt: iso(row.updated_at),
  }
}

async function assertReference(table: string, id: string | null, label: string) {
  if (!id) return
  const row = await db.from(table).where('id', id).first()
  if (!row) throw new PurchasingCaptureError(`${label} tidak ditemukan.`)
}

export default class PurchasingCaptureService {
  static async upsertVisit(actor: User, id: string, input: Record<string, unknown>) {
    const visitId = uuid(id, 'ID kunjungan')
    const version = positiveInteger(input.version, 'Versi', 1)
    const name = text(input.name, 200)
    if (!name) throw new PurchasingCaptureError('Nama kunjungan wajib diisi.')

    const supplierId = optionalUuid(input.supplierId, 'Supplier')
    const purchaseBatchId = optionalUuid(input.purchaseBatchId, 'Batch')
    const warehouseId = optionalUuid(input.warehouseId, 'Gudang')
    const divisionId = optionalUuid(input.divisionId, 'Divisi')
    const purchaseType = text(input.purchaseType, 16) || 'local'
    if (!PURCHASE_TYPES.has(purchaseType)) {
      throw new PurchasingCaptureError('Tipe pembelian tidak valid.')
    }

    await Promise.all([
      assertReference('suppliers', supplierId, 'Supplier'),
      assertReference('purchase_batches', purchaseBatchId, 'Batch'),
      assertReference('warehouses', warehouseId, 'Gudang'),
      assertReference('divisions', divisionId, 'Divisi'),
    ])

    const payload = {
      name,
      supplier_id: supplierId,
      supplier_name: optionalText(input.supplierName, 200),
      supplier_city: optionalText(input.supplierCity, 120),
      supplier_address: optionalText(input.supplierAddress, 500),
      supplier_phone: optionalText(input.supplierPhone, 60),
      purchase_batch_id: purchaseBatchId,
      batch_number: optionalText(input.batchNumber, 120),
      purchase_type: purchaseType,
      countries: countries(input.countries),
      departure_date: optionalDate(input.departureDate, 'Tanggal keberangkatan'),
      target_cbm: optionalNumber(input.targetCbm, 'Target CBM'),
      supplier_invoice_number: optionalText(input.supplierInvoiceNumber, 120),
      invoice_date: optionalDate(input.invoiceDate, 'Tanggal invoice'),
      due_date: optionalDate(input.dueDate, 'Jatuh tempo'),
      currency: (optionalText(input.currency, 8) ?? 'IDR').toUpperCase(),
      exchange_rate: optionalNumber(input.exchangeRate, 'Kurs'),
      warehouse_id: warehouseId,
      warehouse_name: optionalText(input.warehouseName, 150),
      division_id: divisionId,
      division_name: optionalText(input.divisionName, 150),
      notes: optionalText(input.notes, 5000),
      device_id: optionalUuid(input.deviceId, 'Device'),
      app_version: optionalText(input.appVersion, 32),
    }

    return db.transaction(async (trx) => {
      const current = await trx
        .from('purchasing_capture_visits')
        .where('id', visitId)
        .forUpdate()
        .first()

      if (current && current.user_id !== actor.id) {
        throw new PurchasingCaptureError('Kunjungan tidak ditemukan.', 404)
      }

      if (!current) {
        const [inserted] = await trx
          .table('purchasing_capture_visits')
          .insert({
            id: visitId,
            user_id: actor.id,
            version,
            ...payload,
            created_at: new Date(),
            updated_at: new Date(),
          })
          .returning('*')
        return mapVisit(inserted)
      }

      if (version < Number(current.version)) {
        throw new PurchasingCaptureError(
          'Kunjungan sudah diperbarui di perangkat lain.',
          409,
          mapVisit(current)
        )
      }

      if (version === Number(current.version)) {
        return mapVisit(current)
      }

      const [updated] = await trx
        .from('purchasing_capture_visits')
        .where('id', visitId)
        .update({ ...payload, version, updated_at: new Date() })
        .returning('*')
      return mapVisit(updated)
    })
  }

  static async upsertItem(actor: User, id: string, input: Record<string, unknown>) {
    const itemId = uuid(id, 'ID item')
    const visitId = uuid(input.visitId, 'ID kunjungan')
    const version = positiveInteger(input.version, 'Versi', 1)
    const name = text(input.name, 250) || 'Item baru'
    const qty = positiveInteger(input.qty, 'Qty', 1)
    const pricePerUnit = number(input.pricePerUnit, 0, 'Harga satuan')
    if (pricePerUnit < 0) throw new PurchasingCaptureError('Harga satuan tidak valid.')

    const visit = await db
      .from('purchasing_capture_visits')
      .where('id', visitId)
      .where('user_id', actor.id)
      .first()
    if (!visit) throw new PurchasingCaptureError('Kunjungan tidak ditemukan.', 404)

    const productId = optionalUuid(input.productId, 'Produk')
    const productRef = optionalUuid(input.productRef, 'Referensi produk')
    const categoryId = optionalUuid(input.categoryId, 'Kategori')
    const typeId = optionalUuid(input.typeId, 'Tipe produk')
    const targetWarehouseId = optionalUuid(input.targetWarehouseId, 'Gudang tujuan')
    const targetDivisionId = optionalUuid(input.targetDivisionId, 'Divisi tujuan')

    await Promise.all([
      assertReference('products', productId, 'Produk'),
      assertReference('product_categories', categoryId, 'Kategori'),
      assertReference('product_types', typeId, 'Tipe produk'),
      assertReference('warehouses', targetWarehouseId, 'Gudang tujuan'),
      assertReference('divisions', targetDivisionId, 'Divisi tujuan'),
    ])

    const payload = {
      visit_id: visitId,
      name,
      code: optionalText(input.code, 120),
      product_id: productId,
      product_ref: productRef,
      category_id: categoryId,
      type_id: typeId,
      type_name: optionalText(input.typeName, 150),
      unit: optionalText(input.unit, 32),
      trade_name: optionalText(input.tradeName, 250),
      description: optionalText(input.description, 5000),
      qty,
      price_per_unit: pricePerUnit,
      currency: (optionalText(input.currency, 8) ?? 'IDR').toUpperCase(),
      notes: optionalText(input.notes, 5000),
      length_mm: optionalNumber(input.lengthMm, 'Panjang'),
      width_mm: optionalNumber(input.widthMm, 'Lebar'),
      height_mm: optionalNumber(input.heightMm, 'Tinggi'),
      diameter_mm: optionalNumber(input.diameterMm, 'Diameter'),
      target_warehouse_id: targetWarehouseId,
      target_division_id: targetDivisionId,
    }

    return db.transaction(async (trx) => {
      const current = await trx
        .from('purchasing_capture_items')
        .where('id', itemId)
        .forUpdate()
        .first()

      if (current && current.visit_id !== visitId) {
        throw new PurchasingCaptureError('Item sudah terhubung ke kunjungan lain.', 409)
      }

      if (!current) {
        const [inserted] = await trx
          .table('purchasing_capture_items')
          .insert({
            id: itemId,
            version,
            ...payload,
            created_at: new Date(),
            updated_at: new Date(),
          })
          .returning('*')
        return mapItem(inserted)
      }

      if (version < Number(current.version)) {
        throw new PurchasingCaptureError(
          'Item sudah diperbarui di perangkat lain.',
          409,
          mapItem(current)
        )
      }

      if (version === Number(current.version)) {
        return mapItem(current)
      }

      const [updated] = await trx
        .from('purchasing_capture_items')
        .where('id', itemId)
        .update({ ...payload, version, updated_at: new Date() })
        .returning('*')
      return mapItem(updated)
    })
  }

  static async uploadPhoto(
    actor: User,
    itemId: string,
    side: string,
    photoId: string,
    file: MultipartFile
  ) {
    const ownedItem = await db
      .from('purchasing_capture_items as i')
      .join('purchasing_capture_visits as v', 'v.id', 'i.visit_id')
      .where('i.id', itemId)
      .where('v.user_id', actor.id)
      .select('i.id')
      .first()

    if (!ownedItem) throw new PurchasingCaptureError('Item tidak ditemukan.', 404)
    if (!SIDES.has(side)) throw new PurchasingCaptureError('Sisi foto tidak valid.')

    const id = uuid(photoId, 'ID foto')
    const photo = await CapturePhotoService.save(file, id, itemId, side)
    return mapPhoto(photo)
  }

  static async photoForViewer(photoId: string) {
    const photo = await db
      .from('purchasing_capture_photos as p')
      .join('purchasing_capture_items as i', 'i.id', 'p.item_id')
      .join('purchasing_capture_visits as v', 'v.id', 'i.visit_id')
      .where('p.id', photoId)
      .select('p.*')
      .first()

    if (!photo) throw new PurchasingCaptureError('Foto tidak ditemukan.', 404)
    return photo
  }
}
