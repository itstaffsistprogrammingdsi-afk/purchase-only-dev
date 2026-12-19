export const BACKUP_FORMAT = 'dsi-purchase-backup'
export const BACKUP_VERSION = 1

export type BackupSummary = {
  visits: number
  items: number
  photos: number
  measurements: number
  masters: number
  totalBytes: number
}

export type BackupPhotoRecord = Record<string, unknown> & {
  id: string
  itemId: string
  side: string
  blobBase64?: string
  blobMime?: string
}

export type BackupData = {
  visits: Record<string, unknown>[]
  items: Record<string, unknown>[]
  photos: BackupPhotoRecord[]
  measurements: Record<string, unknown>[]
  masters: Record<string, unknown>[]
  meta: { key: string; value: unknown }[]
}

export type BackupEnvelope = {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  appName: 'DSI Purchase'
  summary: BackupSummary
  data: BackupData
}

export type BackupParseResult = { ok: true; backup: BackupEnvelope } | { ok: false; error: string }

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function isBase64(value: string) {
  if (!value || value.length % 4 !== 0) return false
  if (!BASE64_PATTERN.test(value)) return false
  try {
    atob(value)
    return true
  } catch {
    return false
  }
}

export function summarizeBackupData(data: BackupData) {
  let photoBytes = 0
  for (const photo of data.photos) {
    if (photo.blobBase64 && isBase64(photo.blobBase64)) {
      const padding = photo.blobBase64.endsWith('==') ? 2 : photo.blobBase64.endsWith('=') ? 1 : 0
      photoBytes += (photo.blobBase64.length * 3) / 4 - padding
    }
  }
  return {
    visits: data.visits.length,
    items: data.items.length,
    photos: data.photos.length,
    measurements: data.measurements.length,
    masters: data.masters.length,
    photoBytes,
  }
}

export function createBackupEnvelope(
  data: BackupData,
  options: { exportedAt?: string; totalBytes?: number } = {}
): BackupEnvelope {
  const counts = summarizeBackupData(data)
  const totalBytes =
    typeof options.totalBytes === 'number' &&
    Number.isFinite(options.totalBytes) &&
    options.totalBytes >= 0
      ? Math.round(options.totalBytes)
      : counts.photoBytes

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: options.exportedAt ?? new Date().toISOString(),
    appName: 'DSI Purchase',
    summary: {
      visits: counts.visits,
      items: counts.items,
      photos: counts.photos,
      measurements: counts.measurements,
      masters: counts.masters,
      totalBytes,
    },
    data,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function validateRows(
  value: unknown,
  label: string,
  requireId = true
): { ok: true; rows: Record<string, unknown>[] } | { ok: false; error: string } {
  if (!Array.isArray(value)) {
    return { ok: false, error: `Bagian ${label} pada backup tidak valid.` }
  }
  for (const row of value) {
    if (!isRecord(row)) {
      return { ok: false, error: `Baris ${label} pada backup tidak valid.` }
    }
    if (requireId && (typeof row.id !== 'string' || !row.id.trim())) {
      return { ok: false, error: `Ada baris ${label} pada backup tanpa ID.` }
    }
  }
  return { ok: true, rows: value as Record<string, unknown>[] }
}

function validatePhotos(
  value: unknown
): { ok: true; rows: BackupPhotoRecord[] } | { ok: false; error: string } {
  const rows = validateRows(value, 'foto')
  if (!rows.ok) return rows
  for (const row of rows.rows) {
    const id = String(row.id)
    if (
      typeof row.itemId !== 'string' ||
      !row.itemId.trim() ||
      typeof row.side !== 'string' ||
      !row.side.trim()
    ) {
      return { ok: false, error: `Foto ${id} pada backup tidak lengkap.` }
    }
    if (row.blobBase64 !== undefined) {
      if (typeof row.blobBase64 !== 'string' || !isBase64(row.blobBase64)) {
        return { ok: false, error: `Foto ${id} pada backup rusak (data gambar tidak valid).` }
      }
    }
    if (row.blobMime !== undefined && typeof row.blobMime !== 'string') {
      return { ok: false, error: `Foto ${id} pada backup rusak (tipe gambar tidak valid).` }
    }
  }
  return { ok: true, rows: rows.rows as BackupPhotoRecord[] }
}

function validateMeta(
  value: unknown
): { ok: true; rows: { key: string; value: unknown }[] } | { ok: false; error: string } {
  if (value === undefined) return { ok: true, rows: [] }
  if (!Array.isArray(value)) return { ok: false, error: 'Bagian meta pada backup tidak valid.' }
  for (const row of value) {
    if (!isRecord(row) || typeof row.key !== 'string' || !row.key.trim()) {
      return { ok: false, error: 'Ada baris meta pada backup tanpa key.' }
    }
  }
  return { ok: true, rows: value as { key: string; value: unknown }[] }
}

export function validateBackup(raw: unknown): BackupParseResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'File backup tidak valid atau rusak.' }
  }
  if (raw.format !== BACKUP_FORMAT) {
    return { ok: false, error: 'File ini bukan backup DSI Purchase.' }
  }
  if (raw.version !== BACKUP_VERSION) {
    return {
      ok: false,
      error: `Versi backup ${String(raw.version)} tidak didukung. Hanya versi ${BACKUP_VERSION} yang bisa dipulihkan.`,
    }
  }
  if (typeof raw.exportedAt !== 'string' || !raw.exportedAt.trim()) {
    return { ok: false, error: 'Waktu pembuatan backup tidak valid.' }
  }
  if (!isRecord(raw.data)) {
    return { ok: false, error: 'Isi data backup tidak ditemukan.' }
  }

  const data = raw.data
  const visits = validateRows(data.visits, 'pembelian')
  if (!visits.ok) return visits
  const items = validateRows(data.items, 'barang')
  if (!items.ok) return items
  const photos = validatePhotos(data.photos)
  if (!photos.ok) return photos
  const measurements = validateRows(data.measurements, 'pengukuran')
  if (!measurements.ok) return measurements
  const masters =
    data.masters === undefined
      ? { ok: true as const, rows: [] }
      : validateRows(data.masters, 'data master')
  if (!masters.ok) return masters
  const meta = validateMeta(data.meta)
  if (!meta.ok) return meta

  const totalBytesRaw = isRecord(raw.summary) ? raw.summary.totalBytes : 0
  const totalBytes =
    typeof totalBytesRaw === 'number' && Number.isFinite(totalBytesRaw) && totalBytesRaw >= 0
      ? Math.round(totalBytesRaw)
      : 0

  const normalizedData: BackupData = {
    visits: visits.rows,
    items: items.rows,
    photos: photos.rows,
    measurements: measurements.rows,
    masters: masters.rows,
    meta: meta.rows,
  }

  return {
    ok: true,
    backup: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: raw.exportedAt,
      appName: 'DSI Purchase',
      summary: {
        visits: normalizedData.visits.length,
        items: normalizedData.items.length,
        photos: normalizedData.photos.length,
        measurements: normalizedData.measurements.length,
        masters: normalizedData.masters.length,
        totalBytes,
      },
      data: normalizedData,
    },
  }
}
