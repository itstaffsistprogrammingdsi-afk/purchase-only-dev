import Dexie, { type Table } from 'dexie'
import type {
  BootstrapPayload,
  CaptureItem,
  CaptureMeasurement,
  CapturePhoto,
  CaptureVisit,
} from './types'

export type SyncState = 'local' | 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed'

export type MetaRecord = {
  key: string
  value: unknown
}

export type MasterKind =
  'supplier' | 'product' | 'batch' | 'warehouse' | 'division' | 'category' | 'type' | 'unit'

export type MasterRecord = {
  id: string
  kind: MasterKind
  refId: string
  name: string
  code: string | null
  data: Record<string, unknown>
  updatedAt: string | null
}

export type LocalVisit = CaptureVisit & {
  ownerId: string
  dirty: boolean
  syncState: SyncState
}

export type LocalItem = CaptureItem & {
  ownerId: string
  dirty: boolean
  syncState: SyncState
}

export type LocalPhoto = CapturePhoto & {
  ownerId: string
  blob?: Blob
  dirty: boolean
  syncState: SyncState
}

export type LocalMeasurement = CaptureMeasurement & {
  ownerId: string
  dirty: boolean
  syncState: SyncState
}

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
