/**
 * Logika cadangan foto dua salinan yang tidak bergantung pada Dexie/Capacitor.
 * Semua operasi baca/tulis database dan media disuntikkan lewat deps supaya
 * kegagalan, retry idempoten, dan file eksternal yang hilang bisa diuji di Node.
 */

export type ImageKind = 'jpeg' | 'png' | 'webp'

export type PhotoBackupMeta = {
  platform: 'android' | 'web'
  state: 'verified' | 'failed' | 'unverified'
  uri?: string
  displayName?: string
  collection?: string
  sha256?: string
  size?: number
  verifiedAt?: number
  error?: string
}

export type StoredPhotoLike = {
  id: string
  sha256: string
  size?: number | null
  blob?: Blob
}

export type NativeSaveResult = {
  uri: string
  displayName: string
  collection: string
  size: number
  sha256: string
  canDecode: boolean
}

export type NativeVerifyResult = {
  exists: boolean
  canDecode: boolean
  size?: number
  sha256?: string
  uri?: string
  error?: string
}

export type PhotoBackupAdapter = {
  isNative: boolean
  savePhoto(input: {
    fileName: string
    mimeType: string
    base64: string
    expectedSha256: string
  }): Promise<NativeSaveResult>
  verifyPhoto(input: {
    uri: string
    expectedSha256?: string
    expectedSize?: number
  }): Promise<NativeVerifyResult>
  findPhoto(input: { fileName: string; expectedSha256?: string }): Promise<NativeVerifyResult>
}

export type PhotoBackupDeps = {
  readPhoto(id: string): Promise<StoredPhotoLike | undefined>
  getMeta<T>(key: string): Promise<T | undefined>
  setMeta(key: string, value: unknown): Promise<void>
  adapter: PhotoBackupAdapter
  now?: () => number
}

export type PhotoBackupStatus = {
  photoId: string
  status: 'verified' | 'incomplete' | 'local-only'
  dbOk: boolean
  externalOk: boolean
  needsBackup: boolean
  platform: 'android' | 'web'
  reason?: string
  error?: string
  uri?: string
  displayName?: string
  collection?: string
  sha256?: string
  size?: number
}

export type PhotoBackupSummary = {
  total: number
  verified: number
  incomplete: number
  localOnly: number
  needsBackup: number
}

const IMAGE_EXT: Record<ImageKind, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' }
const IMAGE_MIME: Record<ImageKind, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

function toHex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return toHex(await crypto.subtle.digest('SHA-256', copy.buffer))
}

export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg'
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp'
  }
  return null
}

export function imageMime(kind: ImageKind) {
  return IMAGE_MIME[kind]
}

export function externalPhotoFileName(photoId: string, kind: ImageKind) {
  return `pembelian-${photoId}.${IMAGE_EXT[kind]}`
}

export function photoBackupMetaKey(photoId: string) {
  return `photoBackup:${photoId}`
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return bytesToBase64(new Uint8Array(await blob.arrayBuffer()))
}

export type DatabasePhotoRead =
  | {
      ok: true
      photo: StoredPhotoLike
      blob: Blob
      bytes: Uint8Array
      kind: ImageKind
      mimeType: string
      sha256: string
      size: number
      fileName: string
    }
  | { ok: false; error: string; photo?: undefined }

export async function readDatabasePhoto(
  photoId: string,
  deps: Pick<PhotoBackupDeps, 'readPhoto'>
): Promise<DatabasePhotoRead> {
  const photo = await deps.readPhoto(photoId)
  if (!photo) return { ok: false, error: 'Record foto tidak ditemukan di database lokal.' }
  const blob = photo.blob
  if (!blob || typeof blob.arrayBuffer !== 'function') {
    return { ok: false, error: 'Blob foto tidak dapat dibaca dari database lokal.' }
  }
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await blob.arrayBuffer())
  } catch {
    return { ok: false, error: 'Isi blob foto tidak dapat dibaca.' }
  }
  if (bytes.length === 0) return { ok: false, error: 'Blob foto kosong.' }
  const kind = sniffImageKind(bytes)
  if (!kind) return { ok: false, error: 'Format blob foto bukan JPG/PNG/WebP yang valid.' }
  if (typeof photo.size === 'number' && photo.size !== bytes.length) {
    return { ok: false, error: 'Ukuran blob foto tidak cocok dengan metadata.' }
  }
  const digest = await sha256HexBytes(bytes)
  if (String(photo.sha256).toLowerCase() !== digest) {
    return { ok: false, error: 'Hash blob foto tidak cocok dengan metadata.' }
  }
  return {
    ok: true,
    photo,
    blob,
    bytes,
    kind,
    mimeType: imageMime(kind),
    sha256: digest,
    size: bytes.length,
    fileName: externalPhotoFileName(photoId, kind),
  }
}

function nowOf(deps: PhotoBackupDeps) {
  return deps.now ? deps.now() : Date.now()
}

function verifiedStatus(
  photoId: string,
  db: Extract<DatabasePhotoRead, { ok: true }>,
  meta: PhotoBackupMeta
): PhotoBackupStatus {
  return {
    photoId,
    status: 'verified',
    dbOk: true,
    externalOk: true,
    needsBackup: false,
    platform: 'android',
    uri: meta.uri,
    displayName: meta.displayName,
    collection: meta.collection,
    sha256: db.sha256,
    size: db.size,
  }
}

function incompleteStatus(
  photoId: string,
  dbOk: boolean,
  reason: string,
  options?: { needsBackup?: boolean; platform?: 'android' | 'web'; meta?: PhotoBackupMeta }
): PhotoBackupStatus {
  return {
    photoId,
    status: 'incomplete',
    dbOk,
    externalOk: false,
    needsBackup: options?.needsBackup ?? dbOk,
    platform: options?.platform ?? 'android',
    reason,
    error: reason,
    uri: options?.meta?.uri,
    displayName: options?.meta?.displayName,
    collection: options?.meta?.collection,
  }
}

function matchesExternal(db: Extract<DatabasePhotoRead, { ok: true }>, result: NativeVerifyResult) {
  return Boolean(
    result.exists &&
    result.canDecode &&
    result.sha256?.toLowerCase() === db.sha256 &&
    typeof result.size === 'number' &&
    result.size === db.size
  )
}

/**
 * Membaca ulang record database dan file media eksternal. Status "aman" hanya
 * diberikan bila keduanya valid; flag meta sebelumnya tidak dipercaya sendirian.
 */
export async function verifyPhotoBackup(
  photoId: string,
  deps: PhotoBackupDeps
): Promise<PhotoBackupStatus> {
  const db = await readDatabasePhoto(photoId, deps)
  if (!db.ok) {
    return incompleteStatus(photoId, false, db.error, {
      needsBackup: false,
      platform: deps.adapter.isNative ? 'android' : 'web',
    })
  }

  if (!deps.adapter.isNative) {
    return {
      photoId,
      status: 'local-only',
      dbOk: true,
      externalOk: false,
      needsBackup: false,
      platform: 'web',
      reason:
        'PWA hanya menyimpan Blob di draft perangkat. File unduhan di folder Download tidak dapat diverifikasi otomatis.',
      sha256: db.sha256,
      size: db.size,
    }
  }

  const key = photoBackupMetaKey(photoId)
  const meta = await deps.getMeta<PhotoBackupMeta>(key)
  if (meta?.platform === 'android' && meta.uri) {
    const verify = await deps.adapter.verifyPhoto({
      uri: meta.uri,
      expectedSha256: db.sha256,
      expectedSize: db.size,
    })
    if (matchesExternal(db, verify)) {
      const next: PhotoBackupMeta = {
        ...meta,
        state: 'verified',
        sha256: db.sha256,
        size: db.size,
        verifiedAt: nowOf(deps),
        error: undefined,
      }
      if (
        meta.state !== 'verified' ||
        meta.sha256 !== db.sha256 ||
        meta.size !== db.size ||
        meta.error
      ) {
        await deps.setMeta(key, next)
      }
      return verifiedStatus(photoId, db, next)
    }
  }

  // Rekonsiliasi setelah proses terputus / meta hilang: cari file dengan nama
  // stabil yang sama dan cocokkan hash sebelum menulis ulang.
  const found = await deps.adapter.findPhoto({
    fileName: db.fileName,
    expectedSha256: db.sha256,
  })
  if (matchesExternal(db, found) && found.uri) {
    const next: PhotoBackupMeta = {
      platform: 'android',
      state: 'verified',
      uri: found.uri,
      displayName: db.fileName,
      collection: meta?.collection,
      sha256: db.sha256,
      size: db.size,
      verifiedAt: nowOf(deps),
    }
    await deps.setMeta(key, next)
    return verifiedStatus(photoId, db, next)
  }

  const reason = meta?.error
    ? `Salinan galeri tidak valid: ${meta.error}`
    : meta?.uri
      ? 'File salinan di Galeri hilang atau rusak. Salin ulang ke Galeri.'
      : 'Salinan galeri belum dibuat.'
  if (meta) {
    await deps.setMeta(key, {
      ...meta,
      platform: 'android',
      state: 'failed',
      error: reason,
      sha256: db.sha256,
      size: db.size,
    })
  }
  return incompleteStatus(photoId, true, reason, { needsBackup: true, meta })
}

export async function ensurePhotoBackup(
  photoId: string,
  deps: PhotoBackupDeps,
  options?: { fresh?: boolean }
): Promise<PhotoBackupStatus> {
  if (!deps.adapter.isNative) {
    return verifyPhotoBackup(photoId, deps)
  }
  const db = await readDatabasePhoto(photoId, deps)
  if (!db.ok) {
    return incompleteStatus(photoId, false, db.error, {
      needsBackup: false,
      platform: 'android',
    })
  }

  const key = photoBackupMetaKey(photoId)
  if (!options?.fresh) {
    const existing = await verifyPhotoBackup(photoId, deps)
    if (existing.status === 'verified') return existing
  }

  const previous = await deps.getMeta<PhotoBackupMeta>(key)
  try {
    // Plugin native menulis, membaca ulang byte, mencocokkan SHA-256/ukuran,
    // dan mendekode gambar sebelum mengembalikan hasil. Base64 memakai byte
    // yang sudah dibaca dari database (tanpa membaca Blob dua kali).
    const result = await deps.adapter.savePhoto({
      fileName: db.fileName,
      mimeType: db.mimeType,
      base64: bytesToBase64(db.bytes),
      expectedSha256: db.sha256,
    })
    if (
      !result.canDecode ||
      result.sha256.toLowerCase() !== db.sha256 ||
      result.size !== db.size ||
      !result.uri
    ) {
      throw new Error('Verifikasi file media setelah ditulis tidak cocok dengan sumber.')
    }
    const stored: PhotoBackupMeta = {
      platform: 'android',
      state: 'verified',
      uri: result.uri,
      displayName: result.displayName,
      collection: result.collection,
      sha256: result.sha256.toLowerCase(),
      size: result.size,
      verifiedAt: nowOf(deps),
    }
    await deps.setMeta(key, stored)
    // Baca ulang record database setelah penulisan untuk memastikan kedua
    // salinan masih cocok dengan sumber; file eksternal sudah diverifikasi
    // oleh pembacaan ulang di plugin native.
    const reread = await readDatabasePhoto(photoId, deps)
    if (!reread.ok || reread.sha256 !== stored.sha256 || reread.size !== stored.size) {
      const reason = reread.ok
        ? 'Record database berubah setelah salinan Galeri dibuat.'
        : reread.error
      await deps.setMeta(key, { ...stored, state: 'failed', error: reason })
      return incompleteStatus(photoId, reread.ok, reason, { needsBackup: true })
    }
    return verifiedStatus(photoId, reread, stored)
  } catch (caught) {
    const reason =
      caught instanceof Error && caught.message
        ? caught.message
        : 'Penulisan salinan ke Galeri gagal.'
    await deps.setMeta(key, {
      ...(previous ?? {}),
      platform: 'android',
      state: 'failed',
      sha256: db.sha256,
      size: db.size,
      error: reason,
    })
    return incompleteStatus(photoId, true, reason, {
      needsBackup: true,
      meta: previous,
    })
  }
}

export async function verifyPhotoBackups(
  photoIds: string[],
  deps: PhotoBackupDeps,
  concurrency = 4
): Promise<PhotoBackupStatus[]> {
  const results = new Array<PhotoBackupStatus>(photoIds.length)
  let cursor = 0
  async function worker() {
    while (cursor < photoIds.length) {
      const index = cursor
      cursor += 1
      results[index] = await verifyPhotoBackup(photoIds[index], deps)
    }
  }
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), photoIds.length || 1) },
    () => worker()
  )
  await Promise.all(workers)
  return results
}

export async function backfillPhotoBackups(
  photoIds: string[],
  deps: PhotoBackupDeps,
  onProgress?: (progress: { current: number; total: number; photoId: string }) => void
): Promise<PhotoBackupStatus[]> {
  const results: PhotoBackupStatus[] = []
  for (let index = 0; index < photoIds.length; index++) {
    const photoId = photoIds[index]
    const status = await ensurePhotoBackup(photoId, deps)
    results.push(status)
    onProgress?.({ current: index + 1, total: photoIds.length, photoId })
  }
  return results
}

export function summarizePhotoBackups(statuses: PhotoBackupStatus[]): PhotoBackupSummary {
  const summary: PhotoBackupSummary = {
    total: statuses.length,
    verified: 0,
    incomplete: 0,
    localOnly: 0,
    needsBackup: 0,
  }
  for (const status of statuses) {
    if (status.status === 'verified') summary.verified += 1
    else if (status.status === 'local-only') summary.localOnly += 1
    else summary.incomplete += 1
    if (status.needsBackup) summary.needsBackup += 1
  }
  return summary
}
