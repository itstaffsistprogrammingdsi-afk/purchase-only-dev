import { itemDisplayName } from '@shared/item_variant'
import { backoffDelayMs, classifySyncFailure, type SyncFailureKind } from '@shared/sync_retry'
import {
  fieldDb,
  getMeta,
  recordAudit,
  saveSyncJob,
  type LocalItem,
  type LocalMeasurement,
  type LocalPhoto,
  type LocalVisit,
  type SyncJobRecord,
} from './store'
import {
  buildDirtyGroups,
  loadOwnerData,
  pauseSyncJobForAuth,
  type DirtyVisitGroup,
} from './sync_queue'
import { AuthExpiredError, CaptureApiError, putJson, uploadPhoto } from './api'

export type SyncResult = {
  visits: number
  items: number
  photos: number
  measurements: number
  conflicts: number
  failed: number
  skipped: number
}

export type SyncProgress = {
  label: string
  current: number
  total: number
}

export type SyncOptions = {
  visitIds?: string[]
}

type ServerVisit = { version: number }
type ServerItem = { version: number; variantId?: string | null }
type ServerPhoto = { path: string; sha256: string }
type ServerMeasurement = { version: number }

type Failure = { kind: SyncFailureKind; message: string }

function measurementPayload(row: LocalMeasurement) {
  return {
    itemId: row.itemId,
    photoId: row.photoId,
    kind: row.kind,
    label: row.label,
    mode: row.mode,
    shape: row.shape,
    view: row.view,
    cardBox: row.cardBox,
    objectBox: row.objectBox,
    points: row.points,
    reference: row.reference,
    measuredMm: row.measuredMm,
    correctedMm: row.correctedMm,
    quality: row.quality,
    method: row.method,
    version: row.version,
  }
}

function visitPayload(visit: LocalVisit, deviceId: string | undefined) {
  return {
    name: visit.name,
    supplierId: visit.supplierId,
    supplierName: visit.supplierName,
    supplierCity: visit.supplierCity,
    supplierAddress: visit.supplierAddress,
    supplierPhone: visit.supplierPhone,
    purchaseBatchId: visit.purchaseBatchId,
    batchNumber: visit.batchNumber,
    purchaseType: visit.purchaseType,
    countries: visit.countries,
    departureDate: visit.departureDate,
    targetCbm: visit.targetCbm,
    supplierInvoiceNumber: visit.supplierInvoiceNumber,
    invoiceDate: visit.invoiceDate,
    dueDate: visit.dueDate,
    currency: visit.currency,
    exchangeRate: visit.exchangeRate,
    warehouseId: visit.warehouseId,
    warehouseName: visit.warehouseName,
    divisionId: visit.divisionId,
    divisionName: visit.divisionName,
    notes: visit.notes,
    version: visit.version,
    deviceId,
  }
}

function itemPayload(item: LocalItem) {
  return {
    visitId: item.visitId,
    name: item.name,
    code: item.code,
    productId: item.productId,
    productRef: item.productRef,
    variantId: item.variantId,
    variantName: item.variantName,
    variantCode: item.variantCode,
    variantGroup: item.variantGroup,
    categoryId: item.categoryId,
    typeId: item.typeId,
    typeName: item.typeName,
    unit: item.unit,
    tradeName: item.tradeName,
    description: item.description,
    qty: item.qty,
    pricePerUnit: item.pricePerUnit,
    currency: item.currency,
    notes: item.notes,
    lengthMm: item.lengthMm,
    widthMm: item.widthMm,
    heightMm: item.heightMm,
    diameterMm: item.diameterMm,
    shape: item.shape ?? null,
    measureMethod: item.measureMethod ?? 'photo',
    targetWarehouseId: item.targetWarehouseId,
    targetDivisionId: item.targetDivisionId,
    version: item.version,
  }
}

function isDirty(record: { dirty: boolean; syncState: string }) {
  return record.dirty && record.syncState !== 'conflict' && record.syncState !== 'synced'
}

export async function pendingSyncCount(ownerId: string) {
  const pendingStates = ['local', 'pending', 'syncing', 'failed'] as const
  const countDirty = <T extends { ownerId: string; dirty: boolean; syncState: string }>(
    table: {
      where(index: string): {
        anyOf(values: readonly string[]): {
          filter(predicate: (row: T) => boolean): { count(): Promise<number> }
        }
      }
    },
    accept?: (row: T) => boolean
  ) =>
    table
      .where('syncState')
      .anyOf(pendingStates)
      .filter((row) => row.ownerId === ownerId && isDirty(row) && (!accept || accept(row)))
      .count()

  const [visits, items, photos, measurements] = await Promise.all([
    countDirty(fieldDb.visits),
    countDirty(fieldDb.items),
    countDirty(fieldDb.photos),
    // Measurement stale sengaja dilewati sync_queue; jangan dihitung sebagai
    // perubahan yang menunggu dikirim.
    countDirty<LocalMeasurement>(fieldDb.measurements, (row) => !row.stale),
  ])

  return {
    visits,
    items,
    photos,
    measurements,
    total: visits + items + photos + measurements,
  }
}

async function markFailed(
  table: 'visits' | 'items' | 'photos' | 'measurements',
  id: string,
  error: unknown
) {
  const message = error instanceof Error ? error.message : 'Sinkronisasi gagal.'
  const conflict = error instanceof CaptureApiError && error.status === 409
  const patch = {
    syncState: (conflict ? 'conflict' : 'failed') as 'conflict' | 'failed',
    syncError: message,
    conflictServer: conflict ? (error.current ?? null) : null,
  }

  if (table === 'visits') {
    const current = await fieldDb.visits.get(id)
    if (current) await fieldDb.visits.put({ ...current, ...patch })
    return
  }

  if (table === 'items') {
    const current = await fieldDb.items.get(id)
    if (current) await fieldDb.items.put({ ...current, ...patch })
    return
  }

  if (table === 'measurements') {
    const current = await fieldDb.measurements.get(id)
    if (current) await fieldDb.measurements.put({ ...current, ...patch })
    return
  }

  const current = await fieldDb.photos.get(id)
  if (current) await fieldDb.photos.put({ ...current, ...patch })
}

type SyncTable = 'visits' | 'items' | 'photos' | 'measurements'

async function restorePending(
  table: SyncTable,
  row: LocalVisit | LocalItem | LocalPhoto | LocalMeasurement
) {
  const next = { ...row, syncState: 'pending' as const, syncError: null }
  if (table === 'visits') await fieldDb.visits.put(next as LocalVisit)
  else if (table === 'items') await fieldDb.items.put(next as LocalItem)
  else if (table === 'photos') await fieldDb.photos.put(next as LocalPhoto)
  else await fieldDb.measurements.put(next as LocalMeasurement)
}

const FAILURE_PRIORITY: Record<SyncFailureKind, number> = {
  auth: 1,
  transient: 2,
  permanent: 3,
  conflict: 4,
}

function failureKind(error: unknown): SyncFailureKind {
  if (error instanceof AuthExpiredError) return 'auth'
  if (error instanceof CaptureApiError && error.status === 409) return 'conflict'
  return classifySyncFailure(error)
}

function mergeFailure(current: Failure | null, next: Failure): Failure {
  if (!current) return next
  return FAILURE_PRIORITY[next.kind] > FAILURE_PRIORITY[current.kind] ? next : current
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Sinkronisasi gagal.'
}

function emptyJob(visitId: string, ownerId: string): SyncJobRecord {
  return {
    visitId,
    ownerId,
    status: 'pending',
    attempts: 0,
    nextAttemptAt: null,
    lastError: null,
    lastFailureKind: null,
    updatedAt: Date.now(),
  }
}

const syncQueues = new Map<string, Promise<SyncResult>>()

export function syncLocalDrafts(
  ownerId: string,
  onProgress?: (progress: SyncProgress) => void,
  options: SyncOptions = {}
): Promise<SyncResult> {
  const previous = syncQueues.get(ownerId)
  const run = async () => {
    if (previous) await previous.catch(() => undefined)
    return runSync(ownerId, onProgress, options)
  }
  const promise = run()
  syncQueues.set(ownerId, promise)
  return promise.finally(() => {
    if (syncQueues.get(ownerId) === promise) syncQueues.delete(ownerId)
  })
}

async function runSync(
  ownerId: string,
  onProgress: ((progress: SyncProgress) => void) | undefined,
  options: SyncOptions
): Promise<SyncResult> {
  if (typeof navigator === 'undefined' || !navigator.onLine) {
    throw new Error('Perangkat sedang offline. Data tetap tersimpan di perangkat.')
  }

  const deviceId = await getMeta<string>('deviceId')
  const data = await loadOwnerData(ownerId)
  const groups = buildDirtyGroups(data, ownerId)
  const wanted = options.visitIds ? new Set(options.visitIds) : null
  const selected = [...groups.values()]
    .filter((group) => group.total > 0 && (!wanted || wanted.has(group.visitId)))
    .sort((left, right) => (left.visit?.updatedAt ?? 0) - (right.visit?.updatedAt ?? 0))

  const result: SyncResult = {
    visits: 0,
    items: 0,
    photos: 0,
    measurements: 0,
    conflicts: 0,
    failed: 0,
    skipped: 0,
  }
  const total = selected.reduce((sum, group) => sum + group.total, 0)
  let current = 0
  const progress = (label: string) => {
    current += 1
    onProgress?.({ label, current, total })
  }

  for (const group of selected) {
    await syncVisitGroup(group, ownerId, deviceId, result, progress)
  }

  return result
}

async function syncVisitGroup(
  group: DirtyVisitGroup,
  ownerId: string,
  deviceId: string | undefined,
  result: SyncResult,
  progress: (label: string) => void
) {
  const visitId = group.visitId
  const existingJob = await fieldDb.syncJobs.get(visitId)
  const job = existingJob ?? emptyJob(visitId, ownerId)
  const attempts = job.attempts
  const startedAt = Date.now()
  await saveSyncJob({
    ...job,
    status: 'syncing',
    lastError: null,
    nextAttemptAt: null,
    updatedAt: startedAt,
  })

  let failure: Failure | null = null
  let aborted = false
  let skipped = 0
  let groupSent = 0
  let processed = 0

  const handleEntityError = async (
    table: SyncTable,
    row: LocalVisit | LocalItem | LocalPhoto | LocalMeasurement,
    error: unknown
  ) => {
    if (error instanceof AuthExpiredError) {
      await restorePending(table, row)
      await pauseSyncJobForAuth(ownerId, visitId, error.message)
      await recordAudit({
        ownerId,
        visitId,
        type: 'sync_failed',
        summary: `Sesi berakhir saat mengirim: ${error.message}`,
      })
      throw error
    }
    const kind = failureKind(error)
    if (kind === 'conflict') result.conflicts += 1
    else result.failed += 1
    await markFailed(table, String(row.id), error)
    failure = mergeFailure(failure, { kind, message: errorMessage(error) })
    if (kind === 'transient' || kind === 'auth') aborted = true
  }

  if (group.dirtyVisit) {
    const visit = group.dirtyVisit
    await fieldDb.visits.put({ ...visit, syncState: 'syncing', syncError: null })
    try {
      const response = await putJson<ServerVisit>(
        `/api/purchasing/capture/visits/${visit.id}`,
        visitPayload(visit, deviceId)
      )
      const latest = await fieldDb.visits.get(visit.id)
      if (latest && latest.updatedAt === visit.updatedAt) {
        await fieldDb.visits.put({
          ...latest,
          version: response.version,
          dirty: false,
          syncState: 'synced',
          syncError: null,
          conflictServer: null,
        })
        result.visits += 1
        groupSent += 1
        processed += 1
      } else {
        if (latest) await fieldDb.visits.put({ ...latest, syncState: 'pending' })
        result.skipped += 1
        skipped += 1
      }
    } catch (error) {
      await handleEntityError('visits', visit, error)
    } finally {
      progress(`Pembelian ${visit.name || 'tanpa judul'}`)
    }
  }

  if (!aborted) {
    for (const item of group.dirtyItems) {
      await fieldDb.items.put({ ...item, syncState: 'syncing', syncError: null })
      try {
        const response = await putJson<ServerItem>(
          `/api/purchasing/capture/items/${item.id}`,
          itemPayload(item)
        )
        const latest = await fieldDb.items.get(item.id)
        if (latest && latest.updatedAt === item.updatedAt) {
          await fieldDb.items.put({
            ...latest,
            variantId: response.variantId ?? latest.variantId,
            version: response.version,
            dirty: false,
            syncState: 'synced',
            syncError: null,
            conflictServer: null,
          })
          result.items += 1
          groupSent += 1
          processed += 1
        } else {
          if (latest) await fieldDb.items.put({ ...latest, syncState: 'pending' })
          result.skipped += 1
          skipped += 1
        }
      } catch (error) {
        await handleEntityError('items', item, error)
      } finally {
        progress(
          `Barang ${item.variantName ? itemDisplayName(item.name, item.variantName) : item.name || 'baru'}`
        )
      }
      if (aborted) break
    }
  }

  if (!aborted) {
    for (const photo of group.dirtyPhotos) {
      if (!photo.blob) continue
      await fieldDb.photos.put({ ...photo, syncState: 'syncing', syncError: null })
      try {
        const response = await uploadPhoto<ServerPhoto>(
          photo.itemId,
          photo.side,
          photo.id,
          photo.blob
        )
        const latest = await fieldDb.photos.get(photo.id)
        if (latest && latest.updatedAt === photo.updatedAt) {
          await fieldDb.photos.put({
            ...latest,
            path: response.path,
            sha256: response.sha256,
            dirty: false,
            syncState: 'synced',
            syncError: null,
            conflictServer: null,
          })
          result.photos += 1
          groupSent += 1
          processed += 1
        } else {
          if (latest) await fieldDb.photos.put({ ...latest, syncState: 'pending' })
          result.skipped += 1
          skipped += 1
        }
      } catch (error) {
        await handleEntityError('photos', photo, error)
      } finally {
        progress(`Foto ${photo.side}`)
      }
      if (aborted) break
    }
  }

  if (!aborted) {
    for (const measurement of group.dirtyMeasurements) {
      await fieldDb.measurements.put({ ...measurement, syncState: 'syncing', syncError: null })
      try {
        const response = await putJson<ServerMeasurement>(
          `/api/purchasing/capture/measurements/${measurement.id}`,
          measurementPayload(measurement)
        )
        const latest = await fieldDb.measurements.get(measurement.id)
        if (latest && latest.updatedAt === measurement.updatedAt) {
          await fieldDb.measurements.put({
            ...latest,
            version: response.version,
            dirty: false,
            syncState: 'synced',
            syncError: null,
            conflictServer: null,
          })
          result.measurements += 1
          groupSent += 1
          processed += 1
        } else {
          if (latest) await fieldDb.measurements.put({ ...latest, syncState: 'pending' })
          result.skipped += 1
          skipped += 1
        }
      } catch (error) {
        await handleEntityError('measurements', measurement, error)
      } finally {
        progress(`Ukuran ${measurement.label || measurement.kind}`)
      }
      if (aborted) break
    }
  }

  if (!failure) {
    const visitItems = await fieldDb.items.where('visitId').equals(visitId).toArray()
    const itemIds = visitItems.map((item) => item.id)
    const [currentVisit, conflictPhotoCount, conflictMeasurementCount] = await Promise.all([
      fieldDb.visits.get(visitId),
      itemIds.length > 0
        ? fieldDb.photos
            .where('itemId')
            .anyOf(itemIds)
            .filter((row) => row.syncState === 'conflict')
            .count()
        : Promise.resolve(0),
      itemIds.length > 0
        ? fieldDb.measurements
            .where('itemId')
            .anyOf(itemIds)
            .filter((row) => row.syncState === 'conflict')
            .count()
        : Promise.resolve(0),
    ])
    const conflictItem = visitItems.find((item) => item.syncState === 'conflict')
    const conflict =
      currentVisit?.syncState === 'conflict'
        ? currentVisit
        : (conflictItem ??
          (conflictPhotoCount > 0 || conflictMeasurementCount > 0 ? currentVisit : null))
    if (conflict) {
      failure = {
        kind: 'conflict',
        message:
          conflict.syncError ??
          (conflictItem?.syncError || 'Ada data yang berkonflik dengan server.'),
      }
    }
  }

  const finalNow = Date.now()
  if (failure) {
    const failed = failure as Failure
    const nextAttempts = attempts + 1
    const retryable = failed.kind === 'transient'
    await saveSyncJob({
      ...job,
      status: 'failed',
      attempts: nextAttempts,
      lastError: failed.message,
      lastFailureKind: failed.kind,
      nextAttemptAt: retryable ? finalNow + backoffDelayMs(nextAttempts, Math.random()) : null,
      updatedAt: finalNow,
    })
    await recordAudit({
      ownerId,
      visitId,
      type: 'sync_failed',
      summary: `${
        failed.kind === 'conflict'
          ? 'Konflik data'
          : retryable
            ? 'Gagal sementara'
            : failed.kind === 'permanent'
              ? 'Gagal'
              : 'Gagal'
      }: ${failed.message}`,
    })
    return
  }

  if (skipped > 0) {
    await saveSyncJob({
      ...job,
      status: 'pending',
      nextAttemptAt: finalNow + 2_000,
      lastError: null,
      lastFailureKind: null,
      updatedAt: finalNow,
    })
    return
  }

  await saveSyncJob({
    ...job,
    status: 'sent',
    attempts: 0,
    nextAttemptAt: null,
    lastError: null,
    lastFailureKind: null,
    updatedAt: finalNow,
  })
  if (processed > 0 || groupSent > 0) {
    await recordAudit({
      ownerId,
      visitId,
      type: 'sync_succeeded',
      summary: `${groupSent} perubahan terkirim ke server.`,
    })
  }
}
