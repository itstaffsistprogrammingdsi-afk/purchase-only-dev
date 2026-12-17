import type { NativeSaveResult, NativeVerifyResult, PhotoBackupAdapter } from '@shared/photo_backup'

const GALLERY_SAVE_WINDOW_MS = 2 * 60 * 1000

type NativePhotoBackupPlugin = {
  savePhoto(options: {
    fileName: string
    mimeType: string
    base64: string
    expectedSha256: string
  }): Promise<NativeSaveResult>
  verifyPhoto(options: {
    uri: string
    expectedSha256?: string
    expectedSize?: number
  }): Promise<NativeVerifyResult>
  findPhoto(options: { fileName: string; expectedSha256?: string }): Promise<NativeVerifyResult>
}

type CapacitorGlobal = {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
  Plugins?: Record<string, unknown>
}

function capacitorGlobal(): CapacitorGlobal | null {
  if (typeof window === 'undefined') return null
  return (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor ?? null
}

function nativePlugin(): NativePhotoBackupPlugin | null {
  const cap = capacitorGlobal()
  if (!cap || !isNativeAndroid()) return null
  return (cap.Plugins?.PhotoBackup as NativePhotoBackupPlugin | undefined) ?? null
}

export function isNativeAndroid() {
  const cap = capacitorGlobal()
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android')
}

export function hasNativePhotoBackup() {
  return Boolean(nativePlugin())
}

export function nativePhotoBackupAdapter(): PhotoBackupAdapter {
  return {
    isNative: isNativeAndroid(),
    savePhoto: async (input) => {
      const plugin = nativePlugin()
      if (!plugin) throw new Error('Plugin cadangan foto belum tersedia di APK ini.')
      return plugin.savePhoto(input)
    },
    verifyPhoto: async (input): Promise<NativeVerifyResult> => {
      const plugin = nativePlugin()
      if (!plugin) return { exists: false, canDecode: false, error: 'Plugin cadangan belum ada.' }
      return plugin.verifyPhoto(input)
    },
    findPhoto: async (input): Promise<NativeVerifyResult> => {
      const plugin = nativePlugin()
      if (!plugin) return { exists: false, canDecode: false }
      return plugin.findPhoto(input)
    },
  }
}

function extensionOf(file: Blob, fallback = 'jpg') {
  const name = 'name' in file && typeof file.name === 'string' ? file.name : ''
  const fromName = name.match(/\.([a-z0-9]+)$/i)?.[1]
  if (fromName) return fromName.toLowerCase()
  if (file.type === 'image/png') return 'png'
  if (file.type === 'image/webp') return 'webp'
  return fallback
}

function timestamp() {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '-',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('')
}

export function isAndroidDevice() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

/**
 * Android Chrome does not put photos returned by a camera file input into the
 * system gallery. A normal download is indexed by MediaStore, so the photo is
 * visible in the phone's gallery without adding a native wrapper.
 */
export function savePhotoToGallery(blob: Blob, fileName?: string) {
  if (!isAndroidDevice()) return false
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName ?? `foto-pembelian-${timestamp()}.${extensionOf(blob)}`
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

/**
 * Only copy freshly captured photos. Old photos selected from the gallery are
 * already in the user's gallery and should not be duplicated in Downloads.
 */
export function saveRecentCaptureToGallery(file: File, prefix = 'foto-pembelian') {
  if (!isAndroidDevice()) return false
  const age = Date.now() - file.lastModified
  if (Number.isFinite(file.lastModified) && age > GALLERY_SAVE_WINDOW_MS) return false
  return savePhotoToGallery(file, `${prefix}-${timestamp()}.${extensionOf(file)}`)
}
