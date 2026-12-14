import { fieldDb, getMeta, type LocalItem, type LocalVisit } from './store'
import { AuthExpiredError, CaptureApiError, putJson, uploadPhoto } from './api'

export type SyncResult = {
  visits: number
  items: number
  photos: number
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
type ServerItem = { version: number }
type ServerPhoto = { path: string; sha256: string }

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
  const [visits, items, photos] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
  ])

  return {
    visits: visits.filter((row) => row.ownerId === ownerId && isDirty(row)).length,
    items: items.filter((row) => row.ownerId === ownerId && isDirty(row)).length,
    photos: photos.filter((row) => row.ownerId === ownerId && isDirty(row)).length,
    total:
      visits.filter((row) => row.ownerId === ownerId && isDirty(row)).length +
      items.filter((row) => row.ownerId === ownerId && isDirty(row)).length +
      photos.filter((row) => row.ownerId === ownerId && isDirty(row)).length,
  }
}

async function markFailed(table: 'visits' | 'items' | 'photos', id: string, error: unknown) {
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
  const [allVisits, allItems, allPhotos] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
  ])
  const visits = allVisits.filter((row) => row.ownerId === ownerId && isDirty(row))
  const items = allItems.filter((row) => row.ownerId === ownerId && isDirty(row))
  const photos = allPhotos.filter(
    (row) => row.ownerId === ownerId && isDirty(row) && Boolean(row.blob)
  )

  const total = visits.length + items.length + photos.length
  const result: SyncResult = {
    visits: 0,
    items: 0,
    photos: 0,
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
      progress(`Kunjungan ${visit.name || 'tanpa nama'}`)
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
      progress(`Item ${item.name || 'baru'}`)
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

  return result
}
