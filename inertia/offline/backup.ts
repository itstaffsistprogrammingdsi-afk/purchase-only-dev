import {
  base64ToBytes,
  bytesToBase64,
  createBackupEnvelope,
  validateBackup,
  type BackupData,
  type BackupEnvelope,
  type BackupPhotoRecord,
} from '@shared/backup_format'
import { sha256Hex } from './photos'
import {
  fieldDb,
  recordAudit,
  type LocalItem,
  type LocalMeasurement,
  type LocalPhoto,
  type LocalVisit,
  type MasterRecord,
  type MetaRecord,
} from './store'

const SAFE_META_KEY = /^(measureShape|measureActiveTarget|photoException):/

export type BackupPreview = {
  envelope: BackupEnvelope
  photoBlobs: Map<string, Blob>
  textBytes: number
}

export type BackupDataCounts = {
  visits: number
  items: number
  photos: number
  measurements: number
  masters: number
}

function bytesOfText(text: string) {
  return new TextEncoder().encode(text).length
}

export function backupFileName(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `dsi-purchase-backup-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}.json`
}

export async function collectBackupData(ownerId: string): Promise<BackupData> {
  const [allVisits, allItems, allPhotos, allMeasurements, allMasters, allMeta] = await Promise.all([
    fieldDb.visits.toArray(),
    fieldDb.items.toArray(),
    fieldDb.photos.toArray(),
    fieldDb.measurements.toArray(),
    fieldDb.masters.toArray(),
    fieldDb.meta.toArray(),
  ])

  const visits = allVisits
    .filter((row) => row.ownerId === ownerId)
    .map((row) => ({ ...row }) as unknown as Record<string, unknown>)
  const items = allItems
    .filter((row) => row.ownerId === ownerId)
    .map((row) => ({ ...row }) as unknown as Record<string, unknown>)
  const measurements = allMeasurements
    .filter((row) => row.ownerId === ownerId)
    .map((row) => ({ ...row }) as unknown as Record<string, unknown>)

  const photos: BackupPhotoRecord[] = []
  for (const photo of allPhotos.filter((row) => row.ownerId === ownerId)) {
    const { blob, ...rest } = photo
    const record = {
      ...rest,
      id: photo.id,
      itemId: photo.itemId,
      side: photo.side,
    } as BackupPhotoRecord
    if (blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      record.blobBase64 = bytesToBase64(bytes)
      record.blobMime = blob.type || 'image/jpeg'
    }
    photos.push(record)
  }

  const masters = allMasters.map((row) => ({ ...row }) as unknown as Record<string, unknown>)
  const meta = allMeta
    .filter((row) => SAFE_META_KEY.test(row.key))
    .map((row) => ({ key: row.key, value: row.value }))

  return { visits, items, photos, measurements, masters, meta }
}

export async function exportBackup(ownerId: string) {
  const data = await collectBackupData(ownerId)
  const exportedAt = new Date().toISOString()
  let envelope = createBackupEnvelope(data, { exportedAt, totalBytes: 0 })
  let json = JSON.stringify(envelope)
  const totalBytes = bytesOfText(json)
  envelope = createBackupEnvelope(data, { exportedAt, totalBytes })
  json = JSON.stringify(envelope)
  return {
    fileName: backupFileName(),
    json,
    envelope,
    bytes: bytesOfText(json),
  }
}

function validateRowsForRestore(data: BackupData): string | null {
  for (const row of data.visits) {
    if (typeof row.name !== 'string') {
      return 'Ada data pembelian pada backup yang tidak lengkap.'
    }
  }
  for (const row of data.items) {
    if (typeof row.visitId !== 'string' || !row.visitId.trim()) {
      return 'Ada data barang pada backup yang tidak lengkap.'
    }
  }
  for (const row of data.measurements) {
    if (typeof row.itemId !== 'string' || !row.itemId.trim()) {
      return 'Ada data pengukuran pada backup yang tidak lengkap.'
    }
  }
  for (const row of data.masters) {
    if (
      typeof row.kind !== 'string' ||
      !row.kind.trim() ||
      typeof row.name !== 'string' ||
      typeof row.refId !== 'string'
    ) {
      return 'Ada data master pada backup yang tidak lengkap.'
    }
  }
  return null
}

export async function parseBackupJson(
  text: string
): Promise<{ ok: true; preview: BackupPreview } | { ok: false; error: string }> {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return {
      ok: false,
      error: 'File backup tidak dapat dibaca. Pastikan file JSON yang dipilih benar.',
    }
  }

  const validated = validateBackup(raw)
  if (!validated.ok) return validated

  const incomplete = validateRowsForRestore(validated.backup.data)
  if (incomplete) return { ok: false, error: incomplete }

  const photoBlobs = new Map<string, Blob>()
  for (const photo of validated.backup.data.photos) {
    if (!photo.blobBase64) continue
    const bytes = base64ToBytes(photo.blobBase64)
    const mime = photo.blobMime || 'image/jpeg'
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer
    const blob = new Blob([buffer], { type: mime })
    if (typeof photo.sha256 === 'string' && photo.sha256.trim()) {
      const actual = await sha256Hex(blob)
      if (actual.toLowerCase() !== photo.sha256.trim().toLowerCase()) {
        return { ok: false, error: `Foto ${photo.id} rusak: checksum tidak cocok.` }
      }
    }
    photoBlobs.set(photo.id, blob)
  }

  return {
    ok: true,
    preview: {
      envelope: validated.backup,
      photoBlobs,
      textBytes: bytesOfText(text),
    },
  }
}

export async function restoreBackup(preview: BackupPreview, ownerId: string) {
  const data = preview.envelope.data
  const restoredVisits: LocalVisit[] = data.visits.map((row) => ({
    ...(row as unknown as LocalVisit),
    ownerId,
  }))
  const restoredItems: LocalItem[] = data.items.map((row) => ({
    ...(row as unknown as LocalItem),
    ownerId,
  }))
  const restoredPhotos: LocalPhoto[] = data.photos.map((row) => {
    const rest: Record<string, unknown> = { ...row }
    delete rest.blobBase64
    delete rest.blobMime
    return {
      ...(rest as unknown as LocalPhoto),
      ownerId,
      blob: preview.photoBlobs.get(row.id),
    }
  })
  const restoredMeasurements: LocalMeasurement[] = data.measurements.map((row) => ({
    ...(row as unknown as LocalMeasurement),
    ownerId,
  }))
  const restoredMasters = data.masters as unknown as MasterRecord[]
  const restoredMeta: MetaRecord[] = data.meta.map((row) => ({ key: row.key, value: row.value }))

  await fieldDb.transaction(
    'rw',
    [
      fieldDb.masters,
      fieldDb.visits,
      fieldDb.items,
      fieldDb.photos,
      fieldDb.measurements,
      fieldDb.meta,
      fieldDb.formDrafts,
      fieldDb.syncJobs,
      fieldDb.auditLog,
    ],
    async () => {
      const [visits, items, photos, measurements, auditRows] = await Promise.all([
        fieldDb.visits.toArray(),
        fieldDb.items.toArray(),
        fieldDb.photos.toArray(),
        fieldDb.measurements.toArray(),
        fieldDb.auditLog.toArray(),
      ])

      const visitIds = visits.filter((row) => row.ownerId === ownerId).map((row) => row.id)
      const itemIds = items.filter((row) => row.ownerId === ownerId).map((row) => row.id)
      const photoIds = photos.filter((row) => row.ownerId === ownerId).map((row) => row.id)
      const measurementIds = measurements
        .filter((row) => row.ownerId === ownerId)
        .map((row) => row.id)
      const auditIds = auditRows
        .filter((row) => row.ownerId === ownerId && typeof row.id === 'number')
        .map((row) => row.id as number)

      if (visitIds.length > 0) await fieldDb.visits.bulkDelete(visitIds)
      if (itemIds.length > 0) await fieldDb.items.bulkDelete(itemIds)
      if (photoIds.length > 0) await fieldDb.photos.bulkDelete(photoIds)
      if (measurementIds.length > 0) await fieldDb.measurements.bulkDelete(measurementIds)
      if (auditIds.length > 0) await fieldDb.auditLog.bulkDelete(auditIds)
      await fieldDb.formDrafts.where('ownerId').equals(ownerId).delete()
      await fieldDb.syncJobs.where('ownerId').equals(ownerId).delete()

      await fieldDb.masters.clear()
      if (restoredMasters.length > 0) await fieldDb.masters.bulkPut(restoredMasters)
      if (restoredVisits.length > 0) await fieldDb.visits.bulkPut(restoredVisits)
      if (restoredItems.length > 0) await fieldDb.items.bulkPut(restoredItems)
      if (restoredPhotos.length > 0) await fieldDb.photos.bulkPut(restoredPhotos)
      if (restoredMeasurements.length > 0) {
        await fieldDb.measurements.bulkPut(restoredMeasurements)
      }

      const metaRows = await fieldDb.meta.toArray()
      const oldSafeKeys = metaRows
        .filter((row) => SAFE_META_KEY.test(row.key))
        .map((row) => row.key)
      if (oldSafeKeys.length > 0) await fieldDb.meta.bulkDelete(oldSafeKeys)
      if (restoredMeta.length > 0) await fieldDb.meta.bulkPut(restoredMeta)
    }
  )

  const counts: BackupDataCounts = {
    visits: restoredVisits.length,
    items: restoredItems.length,
    photos: restoredPhotos.length,
    measurements: restoredMeasurements.length,
    masters: restoredMasters.length,
  }
  for (const visit of restoredVisits.slice(0, 100)) {
    await recordAudit({
      ownerId,
      visitId: visit.id,
      type: 'backup_imported',
      summary: `Dipulihkan dari backup (${counts.visits} pembelian, ${counts.items} barang, ${counts.photos} foto).`,
    })
  }
  return counts
}
