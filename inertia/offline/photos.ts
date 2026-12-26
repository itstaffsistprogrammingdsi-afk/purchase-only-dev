export const PRIMARY_PHOTO_SIDES = [
  { id: 'front', label: 'Depan' },
  { id: 'right', label: 'Kanan' },
  { id: 'left', label: 'Kiri' },
  { id: 'ruler', label: 'Dengan penggaris' },
] as const

export const EXTRA_PHOTO_SIDES = [
  { id: 'back', label: 'Belakang' },
  { id: 'top', label: 'Atas' },
  { id: 'bottom', label: 'Bawah' },
] as const

export const PHOTO_SIDES = [...PRIMARY_PHOTO_SIDES, ...EXTRA_PHOTO_SIDES] as const

export const DOCUMENTATION_SIDE = 'documentation'
export const DOCUMENTATION_LABEL = 'Dokumentasi'

export type PhotoSideEntry = (typeof PHOTO_SIDES)[number]
export type PhotoSide = PhotoSideEntry['id']
export type UploadSide = PhotoSide | typeof DOCUMENTATION_SIDE

export const MAX_PHOTO_DIMENSION = 1600
export const PHOTO_JPEG_QUALITY = 0.82

export type CompressedPhoto = {
  blob: Blob
  width: number
  height: number
  size: number
}

export async function compressImage(file: File): Promise<CompressedPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('File yang dipilih bukan gambar.')
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Gambar tidak dapat dibaca. Coba format JPG, PNG, atau WebP.')
  }

  const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    bitmap.close()
    throw new Error('Kamera tidak dapat menyiapkan gambar di perangkat ini.')
  }

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Gambar gagal dikompresi.'))),
      'image/jpeg',
      PHOTO_JPEG_QUALITY
    )
  })

  return { blob, width, height, size: blob.size }
}

export async function sha256Hex(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function sideLabel(side: string) {
  if (side === DOCUMENTATION_SIDE) return DOCUMENTATION_LABEL
  return PHOTO_SIDES.find((entry) => entry.id === side)?.label ?? side
}

export function formatPhotoSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
