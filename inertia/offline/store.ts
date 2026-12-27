import Dexie, { type Table } from 'dexie'
import type { ShapeKind } from '@shared/measure/shapes'
import type { MeasureMethod } from '@shared/measure/workflow'
import type { BootstrapPayload } from './types'

export type SyncState = 'local' | 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed'

export type MetaRecord = {
  key: string
  value: unknown
}

export type MasterKind =
  | 'supplier'
  | 'product'
  | 'variant'
  | 'batch'
  | 'warehouse'
  | 'division'
  | 'category'
  | 'type'
  | 'unit'

export type MasterRecord = {
  id: string
  kind: MasterKind
  refId: string
  name: string
  code: string | null
  data: Record<string, unknown>
  updatedAt: string | null
}

export type LocalVisit = {
  id: string
  ownerId: string
  name: string
  supplierId: string | null
  supplierName: string | null
  supplierCity: string | null
  supplierAddress: string | null
  supplierPhone: string | null
  purchaseBatchId: string | null
  batchNumber: string | null
  purchaseType: 'import' | 'local'
  countries: string[]
  departureDate: string | null
  targetCbm: number | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  dueDate: string | null
  currency: string
  exchangeRate: number | null
  warehouseId: string | null
  warehouseName: string | null
  divisionId: string | null
  divisionName: string | null
  notes: string | null
  status: 'draft' | 'ready'
  version: number
  dirty: boolean
  syncState: SyncState
  syncError?: string | null
  conflictServer?: Record<string, unknown> | null
  submitStatus?: 'pending_review' | 'finalized' | 'conflict' | 'failed' | null
  submitMessage?: string | null
  submitBlockers?:
    | {
        type: string
        message: string
        itemId?: string
        requestId?: string
        productId?: string
      }[]
    | null
  supplierPurchaseId?: string | null
  submittedAt?: number | null
  submitMutationId?: string | null
  fieldFinalizedAt?: string | null
  createdAt?: number
  createdBy?: string | null
  updatedBy?: string | null
  updatedAt: number
}

export type LocalItem = {
  id: string
  ownerId: string
  visitId: string
  name: string
  code: string | null
  productId: string | null
  productRef: string | null
  variantId: string | null
  variantName: string | null
  variantCode: string | null
  variantGroup: string | null
  categoryId: string | null
  typeId: string | null
  typeName: string | null
  unit: string | null
  tradeName: string | null
  description: string | null
  qty: number
  pricePerUnit: number
  currency: string
  notes: string | null
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  shape?: ShapeKind | null
  measureMethod?: MeasureMethod
  targetWarehouseId: string | null
  targetDivisionId: string | null
  version: number
  dirty: boolean
  syncState: SyncState
  syncError?: string | null
  conflictServer?: Record<string, unknown> | null
  updatedAt: number
}

export type PhotoScope = 'product' | 'variant'

export type LocalPhoto = {
  id: string
  ownerId: string
  itemId: string
  side: string
  /** Foto produk (default) atau foto varian; dipisah di editor APK. */
  photoScope?: PhotoScope
  targetKind?: 'item' | 'package' | 'part'
  targetName?: string | null
  path: string
  sha256: string
  blob?: Blob
  width: number | null
  height: number | null
  size: number | null
  capturedAt: string | null
  version: number
  dirty: boolean
  syncState: SyncState
  syncError?: string | null
  conflictServer?: Record<string, unknown> | null
  updatedAt: number
}

export type MeasurementPoint = { x: number; y: number }

export type MeasurementBox = { x: number; y: number; width: number; height: number }

export type LocalMeasurement = {
  id: string
  ownerId: string
  itemId: string
  photoId: string | null
  kind: 'length' | 'width' | 'height' | 'diameter' | 'custom'
  label: string | null
  mode: 'line' | 'quick' | 'precise'
  shape: 'box' | 'cylinder' | 'sphere' | 'irregular'
  view: 'front' | 'side'
  cardBox: MeasurementBox | null
  objectBox: MeasurementBox | null
  points: {
    corners?: MeasurementPoint[]
    start: MeasurementPoint
    end: MeasurementPoint
    cardStart?: MeasurementPoint
    cardEnd?: MeasurementPoint
    targetKind?: 'item' | 'package' | 'part'
    targetName?: string | null
    referenceSide?: 'long' | 'short'
  } | null
  reference: { name: string; widthMm: number; heightMm: number } | null
  measuredMm: number | null
  correctedMm: number | null
  quality: string
  method: string
  photoSha256: string | null
  stale: boolean
  version: number
  dirty: boolean
  syncState: SyncState
  syncError?: string | null
  conflictServer?: Record<string, unknown> | null
  updatedAt: number
}

export type VisitDraftSummary = LocalVisit & {
  itemCount: number
  photoCount: number
  itemSearch: string
}

export type MasterOptions = Record<MasterKind, MasterRecord[]>

export type OutboxRecord = {
  id?: number
  clientMutationId: string
  entityType: 'visit' | 'item' | 'photo' | 'measurement' | 'submit'
  entityId: string
  operation: 'create' | 'update' | 'delete'
  payload: unknown
  status: SyncState
  attempts: number
  nextAttemptAt: string
  lastError?: string
}

export type FormDraftRecord = {
  id: string
  ownerId: string
  visitId: string
  kind: 'new' | 'edit'
  values: Record<string, unknown>
  updatedAt: number
}

export type SyncJobStatus = 'pending' | 'syncing' | 'failed' | 'sent'

export type SyncJobRecord = {
  visitId: string
  ownerId: string
  status: SyncJobStatus
  attempts: number
  nextAttemptAt: number | null
  lastError: string | null
  lastFailureKind: 'auth' | 'transient' | 'conflict' | 'permanent' | null
  updatedAt: number
}

export type AuditLogRecord = {
  id?: number
  ownerId: string
  visitId: string
  entityId?: string | null
  type: string
  at: number
  actorUserId?: string | null
  actorName?: string | null
  deviceId?: string | null
  summary?: string | null
}

export type BootstrapSummary = {
  serverTime: string
  syncedAt: string
  captureTablesReady: boolean
  limits: BootstrapPayload['limits']
  truncated: BootstrapPayload['truncated']
  counts: BootstrapPayload['counts']
}

class FieldPurchasingDatabase extends Dexie {
  meta!: Table<MetaRecord, string>
  masters!: Table<MasterRecord, string>
  visits!: Table<LocalVisit, string>
  items!: Table<LocalItem, string>
  photos!: Table<LocalPhoto, string>
  measurements!: Table<LocalMeasurement, string>
  outbox!: Table<OutboxRecord, number>
  formDrafts!: Table<FormDraftRecord, string>
  syncJobs!: Table<SyncJobRecord, string>
  auditLog!: Table<AuditLogRecord, number>

  constructor() {
    super('purchase-field-v1')

    this.version(1).stores({
      meta: 'key',
      masters: 'id, kind, name, code, updatedAt',
      visits: 'id, updatedAt, syncState',
      items: 'id, visitId, updatedAt, syncState',
      photos: 'id, itemId, side, syncState',
      measurements: 'id, itemId, syncState',
      outbox: '++id, status, nextAttemptAt, entityType',
    })

    /**
     * Pengukuran versi pertama tidak menyimpan mode/bentuk/kotak. Migrasi ini
     * hanya menambah field baru; baris lama diperlakukan sebagai mode presisi
     * supaya hasil ukur yang sudah ada tidak hilang.
     */
    this.version(2)
      .stores({
        meta: 'key',
        masters: 'id, kind, name, code, updatedAt',
        visits: 'id, updatedAt, syncState',
        items: 'id, visitId, updatedAt, syncState',
        photos: 'id, itemId, side, syncState',
        measurements: 'id, itemId, syncState',
        outbox: '++id, status, nextAttemptAt, entityType',
      })
      .upgrade(async (transaction) => {
        await transaction
          .table('measurements')
          .toCollection()
          .modify((row: Record<string, unknown>) => {
            row.mode = row.mode ?? 'precise'
            row.shape = row.shape ?? 'box'
            row.view = row.view ?? 'front'
            row.cardBox = row.cardBox ?? null
            row.objectBox = row.objectBox ?? null
          })
      })

    /**
     * Varian disimpan sebagai snapshot pada item. Item lama tetap valid
     * dengan seluruh field varian bernilai null.
     */
    this.version(3)
      .stores({
        meta: 'key',
        masters: 'id, kind, name, code, updatedAt',
        visits: 'id, updatedAt, syncState',
        items: 'id, visitId, updatedAt, syncState',
        photos: 'id, itemId, side, syncState',
        measurements: 'id, itemId, syncState',
        outbox: '++id, status, nextAttemptAt, entityType',
      })
      .upgrade(async (transaction) => {
        await transaction
          .table('items')
          .toCollection()
          .modify((row: Record<string, unknown>) => {
            row.variantId = row.variantId ?? null
            row.variantName = row.variantName ?? null
            row.variantCode = row.variantCode ?? null
            row.variantGroup = row.variantGroup ?? null
          })
      })

    /**
     * Tabel baru untuk draft form, antrean sinkronisasi per pembelian, dan
     * riwayat perubahan. Tidak ada tabel/field lama yang dihapus atau diubah.
     */
    this.version(4).stores({
      meta: 'key',
      masters: 'id, kind, name, code, updatedAt',
      visits: 'id, updatedAt, syncState',
      items: 'id, visitId, updatedAt, syncState',
      photos: 'id, itemId, side, syncState',
      measurements: 'id, itemId, syncState',
      outbox: '++id, status, nextAttemptAt, entityType',
      formDrafts: 'id, ownerId, updatedAt',
      syncJobs: 'visitId, ownerId, status, nextAttemptAt',
      auditLog: '++id, ownerId, visitId, at',
    })
  }
}

export const fieldDb = new FieldPurchasingDatabase()

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await fieldDb.meta.get(key)
  return row?.value as T | undefined
}

export async function setMeta(key: string, value: unknown) {
  await fieldDb.meta.put({ key, value })
}

/**
 * Sebuah perangkat dianggap siap bila master data dan sesi user sudah pernah
 * diunduh. Dipakai untuk mencegah deep link langsung ke form kunjungan.
 */
export async function isPrimed(): Promise<boolean> {
  const [user, summary] = await Promise.all([getMeta('user'), getMeta('bootstrapSummary')])
  return Boolean(user && summary)
}

export async function initializeDevice() {
  const existing = await getMeta<string>('deviceId')
  if (existing) return existing

  const deviceId = crypto.randomUUID()
  await setMeta('deviceId', deviceId)
  return deviceId
}

export async function replaceMasters(masters: BootstrapPayload['masters']) {
  const rows: MasterRecord[] = []

  for (const row of masters.suppliers) {
    rows.push({
      id: `supplier:${row.id}`,
      kind: 'supplier',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: { city: row.city, currency: row.currency },
    })
  }

  for (const row of masters.products) {
    rows.push({
      id: `product:${row.id}`,
      kind: 'product',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: {
        tradeName: row.tradeName,
        categoryId: row.categoryId,
        typeId: row.typeId,
        unitId: row.unitId,
        cbmPerUnit: row.cbmPerUnit,
        lengthCm: row.lengthCm,
        widthCm: row.widthCm,
        heightCm: row.heightCm,
        diameterCm: row.diameterCm ?? null,
        shape: row.shape ?? null,
        imageUrl: row.imageUrl ?? null,
      },
    })
  }

  for (const row of masters.variants ?? []) {
    rows.push({
      id: `variant:${row.id}`,
      kind: 'variant',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: { productId: row.productId },
    })
  }

  for (const row of masters.batches) {
    rows.push({
      id: `batch:${row.id}`,
      kind: 'batch',
      refId: row.id,
      name: row.batchNumber,
      code: row.batchNumber,
      updatedAt: row.updatedAt,
      data: {
        purchaseType: row.purchaseType,
        country: row.country,
        countries: row.countries,
        departureDate: row.departureDate,
        exchangeRate: row.exchangeRate,
      },
    })
  }

  for (const row of masters.warehouses) {
    rows.push({
      id: `warehouse:${row.id}`,
      kind: 'warehouse',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: { type: row.type, location: row.location },
    })
  }

  for (const row of masters.divisions) {
    rows.push({
      id: `division:${row.id}`,
      kind: 'division',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: {},
    })
  }

  for (const row of masters.categories) {
    rows.push({
      id: `category:${row.id}`,
      kind: 'category',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: {},
    })
  }

  for (const row of masters.types) {
    rows.push({
      id: `type:${row.id}`,
      kind: 'type',
      refId: row.id,
      name: row.name,
      code: row.code,
      updatedAt: row.updatedAt,
      data: {},
    })
  }

  for (const row of masters.units) {
    rows.push({
      id: `unit:${row.id}`,
      kind: 'unit',
      refId: row.id,
      name: row.name,
      code: null,
      updatedAt: row.updatedAt,
      data: {},
    })
  }

  await fieldDb.transaction('rw', fieldDb.masters, async () => {
    await fieldDb.masters.clear()
    await fieldDb.masters.bulkPut(rows)
  })

  return rows.length
}

export async function masterCounts(): Promise<Record<MasterKind, number>> {
  const kinds: MasterKind[] = [
    'supplier',
    'product',
    'variant',
    'batch',
    'warehouse',
    'division',
    'category',
    'type',
    'unit',
  ]

  const counts = await Promise.all(
    kinds.map(async (kind) => [kind, await fieldDb.masters.where('kind').equals(kind).count()])
  )

  return Object.fromEntries(counts) as Record<MasterKind, number>
}

export async function localCounts() {
  const [visits, items, photos, pending] = await Promise.all([
    fieldDb.visits.count(),
    fieldDb.items.count(),
    fieldDb.photos.count(),
    fieldDb.outbox.where('status').anyOf('local', 'pending', 'syncing', 'failed').count(),
  ])

  return { visits, items, photos, pending }
}

export async function listLocalVisits() {
  return fieldDb.visits.orderBy('updatedAt').reverse().toArray()
}

export async function loadMasterOptions(): Promise<MasterOptions> {
  const rows = await fieldDb.masters.toArray()
  const options: MasterOptions = {
    supplier: [],
    product: [],
    variant: [],
    batch: [],
    warehouse: [],
    division: [],
    category: [],
    type: [],
    unit: [],
  }

  for (const row of rows) {
    options[row.kind].push(row)
  }

  for (const rowsOfKind of Object.values(options)) {
    rowsOfKind.sort((left, right) => left.name.localeCompare(right.name))
  }

  return options
}

export async function getVisit(id: string) {
  return fieldDb.visits.get(id)
}

export async function saveVisit(visit: LocalVisit) {
  await fieldDb.visits.put(visit)
}

export async function getItem(id: string) {
  return fieldDb.items.get(id)
}

export async function listItems(visitId: string) {
  return fieldDb.items.where('visitId').equals(visitId).sortBy('updatedAt')
}

export async function saveItem(item: LocalItem) {
  await fieldDb.items.put(item)
}

export async function listPhotos(itemId: string) {
  return fieldDb.photos.where('itemId').equals(itemId).toArray()
}

export async function listPhotosForItems(itemIds: string[]) {
  if (itemIds.length === 0) return []
  return fieldDb.photos.where('itemId').anyOf(itemIds).toArray()
}

export async function savePhoto(photo: LocalPhoto) {
  await fieldDb.photos.put(photo)
}

export async function replacePhotoForSide(photo: LocalPhoto) {
  await fieldDb.transaction('rw', fieldDb.photos, fieldDb.measurements, async () => {
    const existing = await fieldDb.photos.where('itemId').equals(photo.itemId).toArray()
    const removed = existing.filter((row) => row.side === photo.side && row.id !== photo.id)
    if (removed.length > 0) {
      await fieldDb.photos.bulkDelete(removed.map((row) => row.id))
    }
    await fieldDb.photos.put(photo)

    // Retake membuat bukti ukur lama tidak lagi cocok dengan fotonya.
    const affected = new Set([...removed.map((row) => row.id), photo.id])
    const measurements = await fieldDb.measurements.where('itemId').equals(photo.itemId).toArray()
    const stale = measurements
      .filter((row) => row.photoId && affected.has(row.photoId) && row.photoSha256 !== photo.sha256)
      .map((row) => ({ ...row, stale: true, updatedAt: Date.now() }))

    if (stale.length > 0) await fieldDb.measurements.bulkPut(stale)
  })
}

export async function saveMeasurement(measurement: LocalMeasurement) {
  await fieldDb.measurements.put(measurement)
}

export async function listMeasurementsForItem(itemId: string) {
  return fieldDb.measurements.where('itemId').equals(itemId).toArray()
}

export async function deleteMeasurementsForPhoto(photoId: string) {
  const rows = await fieldDb.measurements.toArray()
  const ids = rows.filter((row) => row.photoId === photoId).map((row) => row.id)
  if (ids.length > 0) await fieldDb.measurements.bulkDelete(ids)
}

export async function deletePhoto(id: string) {
  await fieldDb.transaction('rw', fieldDb.photos, fieldDb.measurements, async () => {
    const now = Date.now()
    const rows = await fieldDb.measurements.toArray()
    const stale = rows
      .filter((row) => row.photoId === id && !row.stale)
      .map((row) => ({ ...row, stale: true, updatedAt: now }))
    if (stale.length > 0) await fieldDb.measurements.bulkPut(stale)
    await fieldDb.photos.delete(id)
  })
}

export async function deleteItemWithPhotos(itemId: string) {
  await fieldDb.transaction('rw', fieldDb.items, fieldDb.photos, fieldDb.measurements, async () => {
    await fieldDb.measurements.where('itemId').equals(itemId).delete()
    await fieldDb.photos.where('itemId').equals(itemId).delete()
    await fieldDb.items.delete(itemId)
  })
}

export async function deleteVisitWithChildren(visitId: string) {
  await fieldDb.transaction(
    'rw',
    fieldDb.visits,
    fieldDb.items,
    fieldDb.photos,
    fieldDb.measurements,
    async () => {
      const items = await fieldDb.items.where('visitId').equals(visitId).toArray()
      const itemIds = items.map((item) => item.id)
      if (itemIds.length > 0) {
        await fieldDb.measurements.where('itemId').anyOf(itemIds).delete()
        await fieldDb.photos.where('itemId').anyOf(itemIds).delete()
      }
      await fieldDb.items.where('visitId').equals(visitId).delete()
      await fieldDb.visits.delete(visitId)
    }
  )
}

export async function touchVisit(visitId: string) {
  const visit = await getVisit(visitId)
  if (!visit) return
  visit.updatedAt = Date.now()
  visit.dirty = true
  if (visit.syncState === 'synced' || visit.syncState === 'local') {
    visit.syncState = 'pending'
  }
  if (visit.submitStatus === 'conflict' || visit.submitStatus === 'failed') {
    visit.submitStatus = null
    visit.submitMessage = null
    visit.submitBlockers = null
  }
  await saveVisit(visit)
}

export async function localDraftSummaries(): Promise<VisitDraftSummary[]> {
  const visits = await listLocalVisits()
  return Promise.all(
    visits.map(async (visit) => {
      const visitItems = await listItems(visit.id)
      const itemIds = visitItems.map((item) => item.id)
      // Hitung lewat indeks itemId agar Blob foto tidak ikut dibaca ke memori.
      const photoCount =
        itemIds.length > 0 ? await fieldDb.photos.where('itemId').anyOf(itemIds).count() : 0
      return {
        ...visit,
        itemCount: visitItems.length,
        photoCount,
        itemSearch: visitItems
          .flatMap((item) => [item.name, item.code, item.variantName, item.variantCode])
          .filter(Boolean)
          .join(' '),
      }
    })
  )
}

export function emptyVisit(ownerId: string): LocalVisit {
  return {
    id: crypto.randomUUID(),
    ownerId,
    name: '',
    supplierId: null,
    supplierName: null,
    supplierCity: null,
    supplierAddress: null,
    supplierPhone: null,
    purchaseBatchId: null,
    batchNumber: null,
    purchaseType: 'local',
    countries: [],
    departureDate: null,
    targetCbm: null,
    supplierInvoiceNumber: null,
    invoiceDate: null,
    dueDate: null,
    currency: 'IDR',
    exchangeRate: 1,
    warehouseId: null,
    warehouseName: null,
    divisionId: null,
    divisionName: null,
    notes: null,
    status: 'draft',
    version: 1,
    dirty: true,
    syncState: 'pending',
    createdAt: Date.now(),
    createdBy: null,
    updatedBy: null,
    updatedAt: Date.now(),
  }
}

export function emptyItem(visit: LocalVisit, ownerId: string): LocalItem {
  return {
    id: crypto.randomUUID(),
    ownerId,
    visitId: visit.id,
    name: '',
    code: null,
    productId: null,
    productRef: null,
    variantId: null,
    variantName: null,
    variantCode: null,
    variantGroup: null,
    categoryId: null,
    typeId: null,
    typeName: null,
    unit: null,
    tradeName: null,
    description: null,
    qty: 1,
    pricePerUnit: 0,
    currency: visit.currency,
    notes: null,
    lengthMm: null,
    widthMm: null,
    heightMm: null,
    diameterMm: null,
    shape: null,
    measureMethod: 'photo',
    targetWarehouseId: visit.warehouseId,
    targetDivisionId: visit.divisionId,
    version: 1,
    dirty: true,
    syncState: 'pending',
    updatedAt: Date.now(),
  }
}

export function newVisitDraftId(ownerId: string) {
  return `new:${ownerId}`
}

export function editVisitDraftId(visitId: string) {
  return `edit:${visitId}`
}

export async function getFormDraft(id: string) {
  return fieldDb.formDrafts.get(id)
}

export async function saveFormDraft(draft: FormDraftRecord) {
  await fieldDb.formDrafts.put(draft)
}

export async function deleteFormDraft(id: string) {
  await fieldDb.formDrafts.delete(id)
}

export async function listFormDrafts(ownerId: string) {
  return fieldDb.formDrafts.where('ownerId').equals(ownerId).toArray()
}

export async function getSyncJob(visitId: string) {
  return fieldDb.syncJobs.get(visitId)
}

export async function saveSyncJob(job: SyncJobRecord) {
  await fieldDb.syncJobs.put(job)
}

export async function listSyncJobs(ownerId: string) {
  return fieldDb.syncJobs.where('ownerId').equals(ownerId).toArray()
}

export async function deleteSyncJob(visitId: string) {
  await fieldDb.syncJobs.delete(visitId)
}

export type ActorIdentity = {
  userId: string | null
  name: string | null
  deviceId: string | null
}

export async function currentActor(): Promise<ActorIdentity> {
  const [user, deviceId] = await Promise.all([
    getMeta<{ id?: string; username?: string; fullName?: string | null }>('user'),
    getMeta<string>('deviceId'),
  ])
  return {
    userId: user?.id ?? null,
    name: user?.fullName?.trim() || user?.username?.trim() || null,
    deviceId: typeof deviceId === 'string' && deviceId ? deviceId : null,
  }
}

function stripControlCharacters(value: string) {
  let output = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    output += code < 32 || code === 127 ? ' ' : char
  }
  return output
}

export function sanitizeAuditSummary(value: string | null | undefined) {
  if (!value) return null
  const cleaned = stripControlCharacters(value)
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [disembunyikan]')
    .replace(/\b(password|passwd|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[disembunyikan]')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null
  return cleaned.slice(0, 180)
}

const AUDIT_LIMIT_PER_OWNER = 500

/**
 * Riwayat bersifat best-effort: kegagalan menulis audit tidak boleh
 * menggagalkan penyimpanan data utama.
 */
export async function recordAudit(input: {
  ownerId: string
  visitId: string
  type: string
  entityId?: string | null
  summary?: string | null
  at?: number
  actor?: Partial<ActorIdentity>
}) {
  try {
    const actor =
      input.actor?.userId || input.actor?.deviceId
        ? {
            userId: input.actor.userId ?? null,
            name: input.actor.name ?? null,
            deviceId: input.actor.deviceId ?? null,
          }
        : await currentActor()
    const row: AuditLogRecord = {
      ownerId: input.ownerId,
      visitId: input.visitId,
      entityId: input.entityId ?? null,
      type: input.type,
      at: input.at ?? Date.now(),
      actorUserId: actor.userId,
      actorName: actor.name,
      deviceId: actor.deviceId,
      summary: sanitizeAuditSummary(input.summary),
    }
    await fieldDb.auditLog.add(row)
    const auditCount = await fieldDb.auditLog.where('ownerId').equals(input.ownerId).count()
    if (auditCount > AUDIT_LIMIT_PER_OWNER) {
      const rows = await fieldDb.auditLog.where('ownerId').equals(input.ownerId).sortBy('at')
      const ids = rows
        .slice(0, auditCount - AUDIT_LIMIT_PER_OWNER)
        .map((item) => item.id)
        .filter((id): id is number => typeof id === 'number')
      if (ids.length > 0) await fieldDb.auditLog.bulkDelete(ids)
    }
  } catch {
    // Audit tidak boleh menghentikan alur simpan utama.
  }
}

export async function listAuditForVisit(visitId: string, limit = 30) {
  const rows = await fieldDb.auditLog.where('visitId').equals(visitId).toArray()
  return rows.sort((left, right) => right.at - left.at).slice(0, limit)
}

export async function clearAuditForOwner(ownerId: string) {
  const rows = await fieldDb.auditLog.where('ownerId').equals(ownerId).toArray()
  const ids = rows.map((row) => row.id).filter((id): id is number => typeof id === 'number')
  if (ids.length > 0) await fieldDb.auditLog.bulkDelete(ids)
}

export type StorageStatus = {
  supported: boolean
  persisted: boolean
  usage: number
  quota: number
}

export async function storageStatus(): Promise<StorageStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { supported: false, persisted: false, usage: 0, quota: 0 }
  }

  const estimate = await navigator.storage.estimate()
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false

  return {
    supported: true,
    persisted,
    usage: estimate.usage ?? 0,
    quota: estimate.quota ?? 0,
  }
}

export async function requestPersistentStorage() {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  return navigator.storage.persist()
}

export function formatBytes(bytes: number) {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}
