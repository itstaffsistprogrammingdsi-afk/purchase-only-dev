import {
  backfillPhotoBackups,
  ensurePhotoBackup,
  externalPhotoFileName,
  photoBackupMetaKey,
  sniffImageKind,
  summarizePhotoBackups,
  verifyPhotoBackup,
  verifyPhotoBackups,
  type PhotoBackupDeps,
  type PhotoBackupStatus,
  type PhotoBackupSummary,
} from '@shared/photo_backup'
import { fieldDb, getMeta, setMeta, type LocalPhoto } from './store'
import { ONLINE_MODE } from './runtime'
import {
  isNativeAndroid,
  nativePhotoBackupAdapter,
  savePhotoToGallery,
} from '../lib/device_gallery'

export type { PhotoBackupStatus, PhotoBackupSummary }

export function photoBackupDeps(): PhotoBackupDeps {
  return {
    readPhoto: (id) => fieldDb.photos.get(id),
    getMeta,
    setMeta,
    adapter: nativePhotoBackupAdapter(),
  }
}

export function verifyPhotoCopy(photoId: string) {
  return verifyPhotoBackup(photoId, photoBackupDeps())
}

export function ensurePhotoCopy(photoId: string, options?: { fresh?: boolean }) {
  return ensurePhotoBackup(photoId, photoBackupDeps(), options)
}

export function verifyPhotoCopies(photoIds: string[], concurrency = 4) {
  return verifyPhotoBackups(photoIds, photoBackupDeps(), concurrency)
}

export function backfillPhotoCopies(
  photoIds: string[],
  onProgress?: (progress: { current: number; total: number; photoId: string }) => void
) {
  return backfillPhotoBackups(photoIds, photoBackupDeps(), onProgress)
}

export function summarizePhotoCopyStatuses(statuses: PhotoBackupStatus[]) {
  return summarizePhotoBackups(statuses)
}

/**
 * PWA tidak bisa membaca ulang file Download. Kita hanya mencatat bahwa
 * unduhan dicoba, tanpa pernah menandai salinan eksternal sebagai terverifikasi.
 */
export async function attemptWebDownloadCopy(photo: LocalPhoto) {
  if (!photo.blob) return
  const bytes = new Uint8Array(await photo.blob.arrayBuffer())
  const kind = sniffImageKind(bytes)
  if (!kind) return
  const fileName = externalPhotoFileName(photo.id, kind)
  savePhotoToGallery(photo.blob, fileName)
  await setMeta(photoBackupMetaKey(photo.id), {
    platform: 'web',
    state: 'unverified',
    displayName: fileName,
    sha256: photo.sha256,
    size: photo.size,
  })
}

export function isNativePhotoBackupAvailable() {
  // APK Online mengunggah foto langsung ke server; salinan Galeri hanya untuk APK Offline.
  return !ONLINE_MODE && isNativeAndroid()
}
