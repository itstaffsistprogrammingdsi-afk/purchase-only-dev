import { itemDisplayName } from '@shared/item_variant'
import {
  isNativePhotoBackupAvailable,
  summarizePhotoCopyStatuses,
  verifyPhotoCopies,
  type PhotoBackupStatus,
  type PhotoBackupSummary,
} from './photo_backup'
import { listPhotosForItems, type LocalItem, type LocalPhoto, type LocalVisit } from './store'
import { DOCUMENTATION_SIDE, sideLabel } from './photos'
import { ONLINE_MODE } from './runtime'

export type ItemFocus = 'photos' | 'details'

export type CompletenessCheck = {
  id: string
  label: string
  ready: boolean
}

export type CompletenessIssue = {
  id: string
  kind: 'visit' | 'item' | 'photos' | 'destination' | 'backup'
  label: string
  detail?: string
  itemId?: string
  focus?: ItemFocus
  photoId?: string
  action:
    | { type: 'editVisit' }
    | { type: 'item'; itemId: string; focus?: ItemFocus }
    | { type: 'addItem' }
    | { type: 'backup'; photoIds: string[] }
}

export type ItemCompletenessResult = {
  item: LocalItem
  photos: LocalPhoto[]
}

export type VisitCompleteness = {
  ready: boolean
  checks: CompletenessCheck[]
  issues: CompletenessIssue[]
  items: Record<string, ItemCompletenessResult>
  photoStatuses: PhotoBackupStatus[]
  backupSummary: PhotoBackupSummary
  photos: LocalPhoto[]
  nativeBackup: boolean
}

export async function assessVisitCompleteness(
  visit: LocalVisit,
  items: LocalItem[],
  options?: { photos?: LocalPhoto[]; backupStatuses?: PhotoBackupStatus[] }
): Promise<VisitCompleteness> {
  const photos = options?.photos ?? (await listPhotosForItems(items.map((item) => item.id)))
  const photoIds = photos.map((photo) => photo.id)
  let photoStatuses = options?.backupStatuses
  if (!photoStatuses) {
    photoStatuses =
      !ONLINE_MODE && photoIds.length > 0
        ? await verifyPhotoCopies(photoIds, Math.min(4, photoIds.length))
        : []
  }
  const backupSummary = summarizePhotoCopyStatuses(photoStatuses)
  const nativeBackup = isNativePhotoBackupAvailable()
  const issues: CompletenessIssue[] = []

  const missingVisitFields: string[] = []
  const isImport = visit.purchaseType === 'import'
  if (!visit.name || !visit.name.trim()) missingVisitFields.push('judul pembelian')
  if (!visit.supplierName) missingVisitFields.push('nama supplier')
  if (isImport && (!visit.currency || !visit.currency.trim())) {
    missingVisitFields.push('mata uang')
  }
  if (isImport && (!visit.exchangeRate || visit.exchangeRate <= 0)) {
    missingVisitFields.push('kurs')
  }
  if (!visit.warehouseId || !visit.divisionId) missingVisitFields.push('tujuan default')
  if (missingVisitFields.length > 0) {
    issues.push({
      id: 'visit:data',
      kind: 'visit',
      label: `Data pembelian belum lengkap: ${missingVisitFields.join(', ')}`,
      action: { type: 'editVisit' },
    })
  }
  if (items.length === 0) {
    issues.push({
      id: 'visit:items',
      kind: 'visit',
      label: 'Belum ada barang pada pembelian ini',
      action: { type: 'addItem' },
    })
  }

  const results: Record<string, ItemCompletenessResult> = {}
  const itemWarehouseReady = items.every((item) =>
    Boolean(
      (item.targetWarehouseId || visit.warehouseId) && (item.targetDivisionId || visit.divisionId)
    )
  )

  for (const item of items) {
    const itemPhotos = photos.filter(
      (photo) => photo.itemId === item.id && photo.side !== DOCUMENTATION_SIDE
    )
    results[item.id] = { item, photos: itemPhotos }

    const missingItemFields: string[] = []
    if (!item.productId && !item.productRef) missingItemFields.push('produk')
    if (!item.name || !item.name.trim()) missingItemFields.push('nama barang')
    if (!Number.isInteger(item.qty) || item.qty < 1) missingItemFields.push('jumlah')
    if (item.variantCode && !item.variantName) missingItemFields.push('nama varian')
    if (
      !(item.targetWarehouseId || visit.warehouseId) ||
      !(item.targetDivisionId || visit.divisionId)
    ) {
      missingItemFields.push('gudang/divisi tujuan')
    }
    if (missingItemFields.length > 0) {
      issues.push({
        id: `item:data:${item.id}`,
        kind: 'item',
        itemId: item.id,
        label: `${itemDisplayName(item.name || 'Barang baru', item.variantName)} belum lengkap: ${missingItemFields.join(', ')}`,
        detail: 'Buka barang untuk melengkapi, atau hapus jika barang tidak terpakai.',
        action: { type: 'item', itemId: item.id },
      })
    }
  }

  const backupReady = !nativeBackup || backupSummary.needsBackup === 0

  if (nativeBackup) {
    for (const status of photoStatuses) {
      if (status.status !== 'incomplete') continue
      const photo = photos.find((row) => row.id === status.photoId)
      const item = items.find((row) => row.id === photo?.itemId)
      issues.push({
        id: `photo-backup:${status.photoId}`,
        kind: 'backup',
        itemId: item?.id,
        photoId: status.photoId,
        focus: 'photos',
        label: `Salinan Galeri belum lengkap: ${
          item ? itemDisplayName(item.name, item.variantName) : 'Barang'
        } · ${sideLabel(photo?.side ?? '')}`,
        detail: status.reason,
        action: { type: 'backup', photoIds: [status.photoId] },
      })
    }
    if (backupSummary.needsBackup > 0 && !photoStatuses.some((s) => s.status === 'incomplete')) {
      issues.push({
        id: 'photo-backup:all',
        kind: 'backup',
        label: `${backupSummary.needsBackup} foto belum tersalin ke Galeri`,
        action: {
          type: 'backup',
          photoIds: photoStatuses.filter((s) => s.needsBackup).map((s) => s.photoId),
        },
      })
    }
  }

  const checks: CompletenessCheck[] = [
    { id: 'visit:supplier', label: 'Supplier terisi', ready: Boolean(visit.supplierName) },
    {
      id: 'visit:exchange',
      label: isImport ? 'Mata uang dan kurs impor terisi' : 'Lokal otomatis IDR (kurs 1)',
      ready:
        !isImport ||
        Boolean(visit.currency?.trim() && visit.exchangeRate && visit.exchangeRate > 0),
    },
    {
      id: 'visit:destination',
      label: 'Tujuan barang terisi',
      ready: Boolean(visit.warehouseId && visit.divisionId),
    },
    { id: 'visit:items', label: 'Minimal satu barang', ready: items.length > 0 },
    {
      id: 'item:photos',
      label: 'Foto (opsional, tidak wajib)',
      ready: items.length > 0,
    },
    {
      id: 'item:destination',
      label: 'Gudang & divisi barang lengkap',
      ready: itemWarehouseReady,
    },
    {
      id: 'warehouse:measurement',
      label: 'Pengukuran dilakukan di gudang',
      ready: true,
    },
    ...(nativeBackup
      ? [
          {
            id: 'photo:backup',
            label: 'Salinan foto aman di HP',
            ready: backupReady,
          },
        ]
      : []),
  ]

  return {
    ready: issues.length === 0,
    checks,
    issues,
    items: results,
    photoStatuses,
    backupSummary,
    photos,
    nativeBackup,
  }
}

export function issueSummary(issues: CompletenessIssue[]) {
  if (issues.length === 0) return ''
  const first = issues.slice(0, 3).map((issue) => issue.label)
  return `${first.join('; ')}${issues.length > 3 ? `; +${issues.length - 3} lainnya` : ''}`
}
