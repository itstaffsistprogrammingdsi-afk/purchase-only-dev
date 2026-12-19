import { itemDisplayName } from '@shared/item_variant'
import { fieldDb, getMeta, type LocalItem, type LocalMeasurement, type LocalVisit } from './store'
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

type ServerVisit = { version: number }
type ServerItem = { version: number; variantId?: string | null }
type ServerPhoto = { path: string; sha256: string }
type ServerMeasurement = { version: number }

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
    targetWarehouseId: item.targetWarehouseId,
    targetDivisionId: item.targetDivisionId,
    version: item.version,
  }
}

function isDirty(record: { dirty: boolean; syncState: string }) {
  return record.dirty && record.syncState !== 'conflict' && record.syncState !== 'synced'
}

export async function pendingSyncCount(ownerId: string) {
  const [visits, items, photos, measurements] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
    fieldDb.measurements.toArray(),
  ])

  const pending = (rows: { ownerId: string; dirty: boolean; syncState: string }[]) =>
    rows.filter((row) => row.ownerId === ownerId && isDirty(row)).length

  return {
    visits: pending(visits),
    items: pending(items),
    photos: pending(photos),
    measurements: pending(measurements),
    total: pending(visits) + pending(items) + pending(photos) + pending(measurements),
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

export async function syncLocalDrafts(
  ownerId: string,
  onProgress?: (progress: SyncProgress) => void
): Promise<SyncResult> {
  if (!navigator.onLine) {
    throw new Error('Perangkat sedang offline. Data tetap tersimpan di perangkat.')
  }

  const deviceId = await getMeta<string>('deviceId')
  const [allVisits, allItems, allPhotos, allMeasurements] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
    fieldDb.measurements.toArray(),
  ])
  const visits = allVisits.filter((row) => row.ownerId === ownerId && isDirty(row))
  const items = allItems.filter((row) => row.ownerId === ownerId && isDirty(row))
  const photos = allPhotos.filter(
    (row) => row.ownerId === ownerId && isDirty(row) && Boolean(row.blob)
  )
  const measurements = allMeasurements.filter(
    (row) => row.ownerId === ownerId && isDirty(row) && !row.stale
  )

  const total = visits.length + items.length + photos.length + measurements.length
  const result: SyncResult = {
    visits: 0,
    items: 0,
    photos: 0,
    measurements: 0,
    conflicts: 0,
    failed: 0,
    skipped: 0,
  }
  let current = 0
  const progress = (label: string) => {
    current += 1
    onProgress?.({ label, current, total })
  }

  for (const visit of visits) {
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
      } else {
        if (latest) await fieldDb.visits.put({ ...latest, syncState: 'pending' })
        result.skipped += 1
      }
    } catch (error) {
      if (error instanceof AuthExpiredError) throw error
      if (error instanceof CaptureApiError && error.status === 409) result.conflicts += 1
      else result.failed += 1
      await markFailed('visits', visit.id, error)
    } finally {
      progress(`Pembelian ${visit.name || 'tanpa judul'}`)
    }
  }

  for (const item of items) {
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
      } else {
        if (latest) await fieldDb.items.put({ ...latest, syncState: 'pending' })
        result.skipped += 1
      }
    } catch (error) {
      if (error instanceof AuthExpiredError) throw error
      if (error instanceof CaptureApiError && error.status === 409) result.conflicts += 1
      else result.failed += 1
      await markFailed('items', item.id, error)
    } finally {
      progress(
        `Barang ${item.variantName ? itemDisplayName(item.name, item.variantName) : item.name || 'baru'}`
      )
    }
  }

  for (const photo of photos) {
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
      } else {
        if (latest) await fieldDb.photos.put({ ...latest, syncState: 'pending' })
        result.skipped += 1
      }
    } catch (error) {
      if (error instanceof AuthExpiredError) throw error
      if (error instanceof CaptureApiError && error.status === 409) result.conflicts += 1
      else result.failed += 1
      await markFailed('photos', photo.id, error)
    } finally {
      progress(`Foto ${photo.side}`)
    }
  }

  for (const measurement of measurements) {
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
      } else {
        if (latest) await fieldDb.measurements.put({ ...latest, syncState: 'pending' })
        result.skipped += 1
      }
    } catch (error) {
      if (error instanceof AuthExpiredError) throw error
      if (error instanceof CaptureApiError && error.status === 409) result.conflicts += 1
      else result.failed += 1
      await markFailed('measurements', measurement.id, error)
    } finally {
      progress(`Ukuran ${measurement.label || measurement.kind}`)
    }
  }

  return result
}
