import db from '@adonisjs/lucid/services/db'
import type { MultipartFile } from '@adonisjs/core/bodyparser'
import CapturePhotoService from '#services/capture_photo_service'
import type User from '#models/user'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SIDES = new Set(['front', 'back', 'left', 'right', 'top', 'bottom', 'documentation', 'ruler'])
const PURCHASE_TYPES = new Set(['import', 'local'])
const MEASUREMENT_KINDS = new Set(['length', 'width', 'height', 'diameter', 'custom'])
const MEASUREMENT_MODES = new Set(['line', 'quick', 'precise'])
const MEASUREMENT_SHAPES = new Set(['box', 'cylinder', 'sphere', 'irregular'])
const MEASURE_METHODS = new Set(['photo', 'manual'])
const MEASUREMENT_VIEWS = new Set(['front', 'side'])
const MEASUREMENT_TARGET_KINDS = new Set(['item', 'package', 'part'])
const MEASUREMENT_REFERENCE_SIDES = new Set(['long', 'short'])
const MEASUREMENT_QUALITIES = new Set(['good', 'fair', 'estimate', 'rejected'])
const MEASUREMENT_METHODS = new Set(['photo_manual', 'photo_marker'])
const MAX_MEASUREMENT_MM = 5000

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
    variantId: row.variant_id ? String(row.variant_id) : null,
    variantName: row.variant_label ? String(row.variant_label) : null,
    variantCode: row.variant_code ? String(row.variant_code) : null,
    variantGroup: row.variant_group ? String(row.variant_group) : null,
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
    shape: row.shape ? String(row.shape) : null,
    measureMethod: row.measure_method ? String(row.measure_method) : 'photo',
    measurementStatus: row.measurement_status ? String(row.measurement_status) : 'pending',
    targetWarehouseId: row.target_warehouse_id ? String(row.target_warehouse_id) : null,
    targetDivisionId: row.target_division_id ? String(row.target_division_id) : null,
    version: Number(row.version),
    updatedAt: iso(row.updated_at),
  }
}

function measurementPoint(value: unknown, field: string) {
  const raw = value as { x?: unknown; y?: unknown } | null
  const x = Number(raw?.x)
  const y = Number(raw?.y)

  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    throw new PurchasingCaptureError(`${field} tidak valid.`)
  }

  return { x, y }
}

function measurementBox(value: unknown, field: string) {
  const raw = value as { x?: unknown; y?: unknown; width?: unknown; height?: unknown } | null
  const x = Number(raw?.x)
  const y = Number(raw?.y)
  const width = Number(raw?.width)
  const height = Number(raw?.height)
  const tolerance = 0.02

  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    x < 0 ||
    y < 0 ||
    x + width > 1 + tolerance ||
    y + height > 1 + tolerance
  ) {
    throw new PurchasingCaptureError(`${field} tidak valid.`)
  }

  return { x, y, width, height }
}

function measurementPoints(value: unknown) {
  const raw = value as { corners?: unknown; start?: unknown; end?: unknown } | null
  if (!raw || !Array.isArray(raw.corners) || raw.corners.length !== 4) {
    throw new PurchasingCaptureError('Empat sudut kartu wajib diisi.')
  }

  return {
    corners: raw.corners.map((point, index) => measurementPoint(point, `Sudut kartu ${index + 1}`)),
    start: measurementPoint(raw.start, 'Titik awal ukur'),
    end: measurementPoint(raw.end, 'Titik akhir ukur'),
  }
}

function optionalMeasurementTarget(value: unknown) {
  const raw = value as { targetKind?: unknown; targetName?: unknown } | null
  const isBlank =
    raw?.targetKind === undefined || raw?.targetKind === null || raw?.targetKind === ''
  if (isBlank) return { targetKind: null, targetName: null }
  const targetKind = text(raw?.targetKind, 16)
  if (!MEASUREMENT_TARGET_KINDS.has(targetKind)) {
    throw new PurchasingCaptureError('Target ukur tidak valid.')
  }
  return { targetKind, targetName: optionalText(raw?.targetName, 80) }
}

function measurementLinePoints(value: unknown) {
  const raw = value as {
    cardStart?: unknown
    cardEnd?: unknown
    start?: unknown
    end?: unknown
    targetKind?: unknown
    targetName?: unknown
    referenceSide?: unknown
  } | null
  if (!raw) {
    throw new PurchasingCaptureError('Garis kartu dan garis barang wajib diisi.')
  }

  const rawTarget =
    raw.targetKind === undefined || raw.targetKind === null || raw.targetKind === ''
      ? 'item'
      : text(raw.targetKind, 16)
  if (!MEASUREMENT_TARGET_KINDS.has(rawTarget)) {
    throw new PurchasingCaptureError('Target ukur tidak valid.')
  }

  const rawSide =
    raw.referenceSide === undefined || raw.referenceSide === null || raw.referenceSide === ''
      ? 'short'
      : text(raw.referenceSide, 8)
  if (!MEASUREMENT_REFERENCE_SIDES.has(rawSide)) {
    throw new PurchasingCaptureError('Sisi acuan kartu tidak valid.')
  }

  return {
    cardStart: measurementPoint(raw.cardStart, 'Titik awal garis kartu'),
    cardEnd: measurementPoint(raw.cardEnd, 'Titik akhir garis kartu'),
    start: measurementPoint(raw.start, 'Titik awal garis barang'),
    end: measurementPoint(raw.end, 'Titik akhir garis barang'),
    targetKind: rawTarget,
    targetName: optionalText(raw.targetName, 80),
    referenceSide: rawSide,
  }
}

function measurementReference(value: unknown) {
  const raw = value as { name?: unknown; widthMm?: unknown; heightMm?: unknown } | null
  const widthMm = Number(raw?.widthMm)
  const heightMm = Number(raw?.heightMm)

  if (!Number.isFinite(widthMm) || widthMm <= 0 || widthMm > MAX_MEASUREMENT_MM) {
    throw new PurchasingCaptureError('Lebar kartu acuan tidak valid.')
  }
  if (!Number.isFinite(heightMm) || heightMm <= 0 || heightMm > MAX_MEASUREMENT_MM) {
    throw new PurchasingCaptureError('Tinggi kartu acuan tidak valid.')
  }

  return { name: text(raw?.name, 80) || 'Kartu acuan', widthMm, heightMm }
}

/**
 * Bentuk kanonis yang disimpan di kolom points. Urutan kunci tetap agar
 * perbandingan idempoten bisa memakai JSON.stringify.
 */
function measurementInput(input: RawRow) {
  const mode = text(input.mode, 12) || 'precise'
  if (!MEASUREMENT_MODES.has(mode)) {
    throw new PurchasingCaptureError('Mode ukur tidak valid.')
  }

  const shape = text(input.shape, 16) || 'box'
  if (!MEASUREMENT_SHAPES.has(shape)) {
    throw new PurchasingCaptureError('Bentuk barang tidak valid.')
  }

  const view = text(input.view, 8) || 'front'
  if (!MEASUREMENT_VIEWS.has(view)) {
    throw new PurchasingCaptureError('Sisi ukur tidak valid.')
  }

  const cardBox = input.cardBox ? measurementBox(input.cardBox, 'Kotak kartu') : null
  const objectBox = input.objectBox ? measurementBox(input.objectBox, 'Kotak barang') : null

  if (mode === 'line') {
    const lines = measurementLinePoints(input.points)
    return {
      mode,
      shape,
      view,
      cardBox: null,
      objectBox: null,
      corners: null,
      start: lines.start,
      end: lines.end,
      cardStart: lines.cardStart,
      cardEnd: lines.cardEnd,
      targetKind: lines.targetKind,
      targetName: lines.targetName,
      referenceSide: lines.referenceSide,
    }
  }

  if (mode === 'quick') {
    if (!cardBox || !objectBox) {
      throw new PurchasingCaptureError('Kotak kartu dan kotak barang wajib diisi.')
    }

    return {
      mode,
      shape,
      view,
      cardBox,
      objectBox,
      corners: null,
      start: null,
      end: null,
      cardStart: null,
      cardEnd: null,
      targetKind: null,
      targetName: null,
      referenceSide: null,
    }
  }

  const corners = measurementPoints(input.points)
  const target = optionalMeasurementTarget(input.points)
  return {
    mode,
    shape,
    view,
    cardBox,
    objectBox,
    corners: corners.corners,
    start: corners.start,
    end: corners.end,
    cardStart: null,
    cardEnd: null,
    targetKind: target.targetKind,
    targetName: target.targetName,
    referenceSide: null,
  }
}

function measurementRowPoints(value: unknown) {
  let raw = value as RawRow | null
  if (typeof value === 'string') {
    try {
      raw = JSON.parse(value) as RawRow
    } catch {
      raw = null
    }
  }

  const mode = raw?.mode === 'line' ? 'line' : raw?.mode === 'quick' ? 'quick' : 'precise'
  const shape =
    typeof raw?.shape === 'string' && MEASUREMENT_SHAPES.has(raw.shape) ? raw.shape : 'box'
  const view = raw?.view === 'side' ? 'side' : 'front'

  let cardBox: ReturnType<typeof measurementBox> | null = null
  let objectBox: ReturnType<typeof measurementBox> | null = null
  try {
    if (raw?.cardBox) cardBox = measurementBox(raw.cardBox, 'Kotak kartu')
    if (raw?.objectBox) objectBox = measurementBox(raw.objectBox, 'Kotak barang')
  } catch {
    cardBox = null
    objectBox = null
  }

  let corners: { x: number; y: number }[] | null = null
  let start: { x: number; y: number } | null = null
  let end: { x: number; y: number } | null = null
  let cardStart: { x: number; y: number } | null = null
  let cardEnd: { x: number; y: number } | null = null
  let targetKind: string | null = null
  let targetName: string | null = null
  let referenceSide: string | null = null

  if (mode === 'line') {
    try {
      const parsed = measurementLinePoints(raw)
      cardStart = parsed.cardStart
      cardEnd = parsed.cardEnd
      start = parsed.start
      end = parsed.end
      targetKind = parsed.targetKind
      targetName = parsed.targetName
      referenceSide = parsed.referenceSide
    } catch {
      cardStart = null
      cardEnd = null
      start = null
      end = null
      targetKind = null
      targetName = null
      referenceSide = null
    }
  } else if (Array.isArray(raw?.corners) && raw.corners.length === 4) {
    try {
      const parsed = measurementPoints(raw)
      corners = parsed.corners
      start = parsed.start
      end = parsed.end
      try {
        const target = optionalMeasurementTarget(raw)
        targetKind = target.targetKind
        targetName = target.targetName
      } catch {
        targetKind = null
        targetName = null
      }
    } catch {
      corners = null
      start = null
      end = null
      targetKind = null
      targetName = null
    }
  }

  return {
    mode,
    shape,
    view,
    cardBox,
    objectBox,
    corners,
    start,
    end,
    cardStart,
    cardEnd,
    targetKind,
    targetName,
    referenceSide,
  }
}

function mapMeasurement(row: RawRow) {
  const points = measurementRowPoints(row.points)
  const parseReference = (value: unknown) => {
    if (typeof value !== 'string') return value ?? null
    try {
      return JSON.parse(value)
    } catch {
      return null
    }
  }

  return {
    id: String(row.id),
    itemId: String(row.item_id),
    photoId: row.photo_id ? String(row.photo_id) : null,
    kind: String(row.kind),
    label: row.label ? String(row.label) : null,
    mode: points.mode,
    shape: points.shape,
    view: points.view,
    cardBox: points.cardBox,
    objectBox: points.objectBox,
    points: points.corners
      ? {
          corners: points.corners,
          start: points.start,
          end: points.end,
          targetKind: points.targetKind,
          targetName: points.targetName,
        }
      : points.mode === 'line' && points.cardStart && points.cardEnd && points.start && points.end
        ? {
            cardStart: points.cardStart,
            cardEnd: points.cardEnd,
            start: points.start,
            end: points.end,
            targetKind: points.targetKind,
            targetName: points.targetName,
            referenceSide: points.referenceSide,
          }
        : null,
    reference: parseReference(row.reference),
    measuredMm: row.measured_mm === null ? null : Number(row.measured_mm),
    correctedMm: row.corrected_mm === null ? null : Number(row.corrected_mm),
    quality: String(row.quality),
    method: String(row.method),
    version: Number(row.version),
    updatedAt: iso(row.updated_at),
  }
}

function measurementMatches(
  current: RawRow,
  payload: {
    photo_id: string | null
    kind: string
    label: string | null
    points: string
    reference: string
    measured_mm: number
    corrected_mm: number | null
    quality: string
    method: string
  }
) {
  try {
    const currentPhoto = current.photo_id ? String(current.photo_id) : null
    const currentCorrected =
      current.corrected_mm === null || current.corrected_mm === undefined
        ? null
        : Number(current.corrected_mm)
    const currentLabel = current.label ? String(current.label) : null

    return (
      currentPhoto === payload.photo_id &&
      String(current.kind) === payload.kind &&
      currentLabel === payload.label &&
      Number(current.measured_mm) === payload.measured_mm &&
      currentCorrected === payload.corrected_mm &&
      String(current.quality) === payload.quality &&
      String(current.method) === payload.method &&
      JSON.stringify(measurementRowPoints(current.points)) === payload.points &&
      JSON.stringify(measurementReference(current.reference)) === payload.reference
    )
  } catch {
    return false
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
    const visitId = uuid(id, 'ID pembelian')
    const version = positiveInteger(input.version, 'Versi', 1)
    const name = text(input.name, 200)
    if (!name) throw new PurchasingCaptureError('Judul pembelian wajib diisi.')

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
        throw new PurchasingCaptureError('Pembelian tidak ditemukan.', 404)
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
          'Pembelian sudah diperbarui di perangkat lain.',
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
    const itemId = uuid(id, 'ID barang')
    const visitId = uuid(input.visitId, 'ID pembelian')
    const version = positiveInteger(input.version, 'Versi', 1)
    const name = text(input.name, 250) || 'Barang baru'
    const qty = positiveInteger(input.qty, 'Qty', 1)
    const pricePerUnit = number(input.pricePerUnit, 0, 'Harga satuan')
    if (pricePerUnit < 0) throw new PurchasingCaptureError('Harga satuan tidak valid.')

    const visit = await db
      .from('purchasing_capture_visits')
      .where('id', visitId)
      .where('user_id', actor.id)
      .first()
    if (!visit) throw new PurchasingCaptureError('Pembelian tidak ditemukan.', 404)

    const productId = optionalUuid(input.productId, 'Produk')
    const productRef = optionalUuid(input.productRef, 'Referensi produk')
    const variantIdInput = optionalUuid(input.variantId, 'Varian')
    const variantNameInput = optionalText(input.variantName, 120)
    const variantCodeInput = optionalText(input.variantCode, 120)
    const variantGroupInput = optionalText(input.variantGroup, 250)
    const categoryId = optionalUuid(input.categoryId, 'Kategori')
    const typeId = optionalUuid(input.typeId, 'Tipe produk')
    const targetWarehouseId = optionalUuid(input.targetWarehouseId, 'Gudang tujuan')
    const targetDivisionId = optionalUuid(input.targetDivisionId, 'Divisi tujuan')
    const shapeInput = optionalText(input.shape, 16)
    if (shapeInput && !MEASUREMENT_SHAPES.has(shapeInput)) {
      throw new PurchasingCaptureError('Bentuk barang tidak valid.')
    }
    const measureMethod = text(input.measureMethod, 16) || 'photo'
    if (!MEASURE_METHODS.has(measureMethod)) {
      throw new PurchasingCaptureError('Metode pengukuran tidak valid.')
    }

    await Promise.all([
      assertReference('products', productId, 'Produk'),
      assertReference('product_categories', categoryId, 'Kategori'),
      assertReference('product_types', typeId, 'Tipe produk'),
      assertReference('warehouses', targetWarehouseId, 'Gudang tujuan'),
      assertReference('divisions', targetDivisionId, 'Divisi tujuan'),
    ])

    const basePayload = {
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
      shape: shapeInput,
      measure_method: measureMethod,
      measurement_status: 'pending',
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
        throw new PurchasingCaptureError('Barang sudah terhubung ke pembelian lain.', 409)
      }

      if (current && version < Number(current.version)) {
        throw new PurchasingCaptureError(
          'Barang sudah diperbarui di perangkat lain.',
          409,
          mapItem(current)
        )
      }

      if (current && version === Number(current.version)) {
        return mapItem(current)
      }

      let resolvedProductId = productId
      let resolvedVariant: {
        id: string | null
        name: string | null
        code: string | null
      } = {
        id: variantIdInput,
        name: variantNameInput,
        code: variantCodeInput,
      }

      if (variantIdInput) {
        const variant = await trx.from('product_variants').where('id', variantIdInput).first()
        if (!variant) throw new PurchasingCaptureError('Varian barang tidak ditemukan.')
        if (productId && String(variant.product_id) !== productId) {
          throw new PurchasingCaptureError('Varian tidak sesuai dengan produk yang dipilih.')
        }
        resolvedProductId = String(variant.product_id)
        resolvedVariant = {
          id: String(variant.id),
          name: String(variant.name),
          code: variant.code ? String(variant.code) : null,
        }
      } else if (variantNameInput && productId) {
        // Varian yang diketik saat pembelian dipelajari ke master. Cari dulu
        // varian yang sudah ada (nama/kode, case-insensitive) agar tidak
        // membuat varian duplikat saat pengguna mengetik ulang varian lama.
        const cleanName = variantNameInput.trim()
        const cleanCode = variantCodeInput?.trim() || null
        let variant = await trx
          .from('product_variants')
          .where('product_id', productId)
          .whereRaw('lower(name) = ?', [cleanName.toLowerCase()])
          .first()
        if (!variant && cleanCode) {
          variant = await trx
            .from('product_variants')
            .where('product_id', productId)
            .whereRaw('lower(code) = ?', [cleanCode.toLowerCase()])
            .first()
        }
        if (!variant) {
          const [inserted] = await trx
            .table('product_variants')
            .insert({
              id: crypto.randomUUID(),
              product_id: productId,
              name: cleanName,
              code: cleanCode,
              created_at: new Date(),
              updated_at: new Date(),
            })
            .onConflict(['product_id', 'name'])
            .ignore()
            .returning('*')
          variant =
            inserted ??
            (await trx
              .from('product_variants')
              .where('product_id', productId)
              .whereRaw('lower(name) = ?', [cleanName.toLowerCase()])
              .first())
        }
        if (variant) {
          resolvedVariant = {
            id: String(variant.id),
            name: String(variant.name),
            code: variant.code ? String(variant.code) : cleanCode,
          }
        }
      }

      const payload = {
        ...basePayload,
        product_id: resolvedProductId,
        variant_id: resolvedVariant.id,
        variant_group: variantGroupInput ?? (resolvedVariant.name ? name : null),
        variant_label: resolvedVariant.name,
        variant_code: resolvedVariant.code,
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

      const [updated] = await trx
        .from('purchasing_capture_items')
        .where('id', itemId)
        .update({ ...payload, version, updated_at: new Date() })
        .returning('*')
      return mapItem(updated)
    })
  }

  /**
   * Upsert idempoten untuk hasil ukur foto. Server tidak menghitung ulang
   * homografi; nilai mm dan titik disimpan sebagai bukti dan audit.
   */
  static async upsertMeasurement(actor: User, id: string, input: Record<string, unknown>) {
    const measurementId = uuid(id, 'ID pengukuran')
    const version = positiveInteger(input.version, 'Versi', 1)
    const itemId = uuid(input.itemId, 'Barang')
    const photoId = optionalUuid(input.photoId, 'Foto')

    const kind = text(input.kind, 16)
    if (!MEASUREMENT_KINDS.has(kind)) {
      throw new PurchasingCaptureError('Jenis ukuran tidak valid.')
    }

    const quality = text(input.quality, 16) || 'estimate'
    if (!MEASUREMENT_QUALITIES.has(quality)) {
      throw new PurchasingCaptureError('Kualitas ukuran tidak valid.')
    }

    const method = text(input.method, 24) || 'photo_manual'
    if (!MEASUREMENT_METHODS.has(method)) {
      throw new PurchasingCaptureError('Metode ukur tidak valid.')
    }

    const measuredMm = number(input.measuredMm, 0, 'Ukuran')
    if (measuredMm <= 0 || measuredMm > MAX_MEASUREMENT_MM) {
      throw new PurchasingCaptureError('Ukuran harus antara 0 dan 5000 mm.')
    }

    const correctedRaw = input.correctedMm
    const correctedMm =
      correctedRaw === null || correctedRaw === undefined || correctedRaw === ''
        ? null
        : number(correctedRaw, 0, 'Koreksi ukuran')
    if (correctedMm !== null && (correctedMm <= 0 || correctedMm > MAX_MEASUREMENT_MM)) {
      throw new PurchasingCaptureError('Koreksi harus antara 0 dan 5000 mm.')
    }

    const points = measurementInput(input)
    const reference = measurementReference(input.reference)
    const label = optionalText(input.label, 120)

    const owned = await db
      .from('purchasing_capture_items')
      .join(
        'purchasing_capture_visits',
        'purchasing_capture_visits.id',
        'purchasing_capture_items.visit_id'
      )
      .where('purchasing_capture_items.id', itemId)
      .where('purchasing_capture_visits.user_id', actor.id)
      .select('purchasing_capture_items.id')
      .first()
    if (!owned) throw new PurchasingCaptureError('Barang tidak ditemukan.', 404)

    if (photoId) {
      const photo = await db
        .from('purchasing_capture_photos')
        .where('id', photoId)
        .where('item_id', itemId)
        .first()
      if (!photo) throw new PurchasingCaptureError('Foto tidak ditemukan.', 422)
    }

    const payload = {
      item_id: itemId,
      photo_id: photoId,
      kind,
      label,
      points: JSON.stringify(points),
      reference: JSON.stringify(reference),
      measured_mm: measuredMm,
      corrected_mm: correctedMm,
      quality,
      method,
    }

    return db.transaction(async (trx) => {
      const current = await trx
        .from('purchasing_capture_measurements')
        .where('id', measurementId)
        .forUpdate()
        .first()

      if (current && String(current.item_id) !== itemId) {
        throw new PurchasingCaptureError(
          'Pengukuran terhubung ke barang lain.',
          409,
          mapMeasurement(current)
        )
      }

      if (!current) {
        const [inserted] = await trx
          .table('purchasing_capture_measurements')
          .insert({
            id: measurementId,
            version,
            ...payload,
            created_at: new Date(),
            updated_at: new Date(),
          })
          .returning('*')
        return mapMeasurement(inserted)
      }

      const unchanged = measurementMatches(current, payload)
      if (
        version < Number(current.version) ||
        (version === Number(current.version) && !unchanged)
      ) {
        throw new PurchasingCaptureError(
          'Pengukuran sudah diperbarui di perangkat lain.',
          409,
          mapMeasurement(current)
        )
      }

      if (version === Number(current.version)) {
        return mapMeasurement(current)
      }

      const [updated] = await trx
        .from('purchasing_capture_measurements')
        .where('id', measurementId)
        .update({ ...payload, version, updated_at: new Date() })
        .returning('*')
      return mapMeasurement(updated)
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

    if (!ownedItem) throw new PurchasingCaptureError('Barang tidak ditemukan.', 404)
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
