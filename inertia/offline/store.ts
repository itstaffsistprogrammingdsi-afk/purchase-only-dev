import Dexie, { type Table } from 'dexie'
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
  targetWarehouseId: string | null
  targetDivisionId: string | null
  version: number
  dirty: boolean
  syncState: SyncState
  syncError?: string | null
  conflictServer?: Record<string, unknown> | null
  updatedAt: number
}

export type LocalPhoto = {
  id: string
  ownerId: string
  itemId: string
  side: string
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
  await saveVisit(visit)
}

export async function localDraftSummaries(): Promise<VisitDraftSummary[]> {
  const [visits, items, photos] = await Promise.all([
    listLocalVisits(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
  ])

  return visits.map((visit) => {
    const visitItems = items.filter((item) => item.visitId === visit.id)
    const itemIds = new Set(visitItems.map((item) => item.id))
    return {
      ...visit,
      itemCount: visitItems.length,
      photoCount: photos.filter((photo) => itemIds.has(photo.itemId)).length,
    }
  })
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
    exchangeRate: null,
    warehouseId: null,
    warehouseName: null,
    divisionId: null,
    divisionName: null,
    notes: null,
    status: 'draft',
    version: 1,
    dirty: true,
    syncState: 'pending',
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
    targetWarehouseId: visit.warehouseId,
    targetDivisionId: visit.divisionId,
    version: 1,
    dirty: true,
    syncState: 'pending',
    updatedAt: Date.now(),
  }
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
