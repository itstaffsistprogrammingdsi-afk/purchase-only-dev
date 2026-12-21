import { shapeLabels, type ShapeKind } from '@shared/measure/shapes'
import { itemDisplayName } from '@shared/item_variant'
import {
  assessItemCompleteness,
  dimensionKindsForPhotoSide,
  dimensionLabel,
  photoGroupKey,
  photoRequirementGroups,
  staleMeasurementKindCount,
  targetKey,
  type ItemCompleteness,
  type MeasureKind,
} from '@shared/measure/workflow'
import {
  isNativePhotoBackupAvailable,
  summarizePhotoCopyStatuses,
  verifyPhotoCopies,
  type PhotoBackupStatus,
  type PhotoBackupSummary,
} from './photo_backup'
import {
  getMeta,
  listMeasurementsForItem,
  listPhotosForItems,
  setMeta,
  type LocalItem,
  type LocalMeasurement,
  type LocalPhoto,
  type LocalVisit,
} from './store'
import { DOCUMENTATION_SIDE, sideLabel } from './photos'

export type ItemFocus = 'photos' | 'dimensions' | 'details'

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']

export type CompletenessCheck = {
  id: string
  label: string
  ready: boolean
}

export type CompletenessIssue = {
  id: string
  kind: 'visit' | 'item' | 'photos' | 'dimensions' | 'destination' | 'stale' | 'backup'
  label: string
  detail?: string
  itemId?: string
  focus?: ItemFocus
  photoId?: string
  group?: string[]
  action:
    | { type: 'editVisit' }
    | { type: 'item'; itemId: string; focus?: ItemFocus }
    | { type: 'addItem' }
    | { type: 'backup'; photoIds: string[] }
}

export type ItemCompletenessResult = {
  item: LocalItem
  shape: ShapeKind
  activeTargetKey: string
  completeness: ItemCompleteness
  exceptedPhotoGroups: string[][]
  staleCount: number
  photos: LocalPhoto[]
  documentationPhotos: LocalPhoto[]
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

function photoTargetKey(photo: LocalPhoto) {
  const kind =
    photo.targetKind === 'package' || photo.targetKind === 'part' ? photo.targetKind : 'item'
  const name = kind === 'part' ? (photo.targetName ?? '').trim() || null : null
  return targetKey(kind, name)
}

function exceptionKey(itemId: string, group: string[]) {
  return `photoException:${itemId}:${photoGroupKey(group)}`
}

async function itemShape(item: LocalItem): Promise<ShapeKind> {
  if (item.shape && SHAPES.includes(item.shape)) return item.shape
  const saved = await getMeta<ShapeKind>(`measureShape:${item.id}`)
  if (saved && SHAPES.includes(saved)) return saved
  // Kompatibilitas item lama tanpa meta bentuk: diameter saja dianggap bola,
  // diameter + tinggi dianggap tabung.
  const hasCircle =
    typeof item.diameterMm === 'number' && Number.isFinite(item.diameterMm) && item.diameterMm > 0
  const hasBoxSide =
    (typeof item.lengthMm === 'number' && item.lengthMm > 0) ||
    (typeof item.widthMm === 'number' && item.widthMm > 0)
  if (hasCircle && !hasBoxSide) {
    return typeof item.heightMm === 'number' && item.heightMm > 0 ? 'cylinder' : 'sphere'
  }
  return 'box'
}

export async function setPhotoGroupException(itemId: string, group: string[], excepted: boolean) {
  await setMeta(exceptionKey(itemId, group), excepted)
}

function groupLabel(group: string[]) {
  return group.map((side) => sideLabel(side)).join(' / ')
}

function missingDimensionDetail(shape: ShapeKind, kind: MeasureKind, photos: LocalPhoto[]) {
  const sides = [...new Set(photos.map((photo) => photo.side))]
  const supporting = sides.filter((side) => dimensionKindsForPhotoSide(shape, side).includes(kind))
  if (supporting.length > 0) {
    return `Foto ${supporting.map((side) => sideLabel(side)).join(' / ')} tersedia; lengkapi ${dimensionLabel(kind).toLowerCase()} lewat ukur atau input manual.`
  }
  return `Belum ada foto yang dapat mengukur ${dimensionLabel(kind).toLowerCase()} untuk bentuk ${shapeLabels[shape].toLowerCase()}; isi manual bila perlu.`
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
      photoIds.length > 0 ? await verifyPhotoCopies(photoIds, Math.min(4, photoIds.length)) : []
  }
  const backupSummary = summarizePhotoCopyStatuses(photoStatuses)
  const nativeBackup = isNativePhotoBackupAvailable()
  const issues: CompletenessIssue[] = []

  const missingVisitFields: string[] = []
  if (!visit.batchNumber) missingVisitFields.push('nomor batch')
  if (!visit.supplierName) missingVisitFields.push('nama supplier')
  if (!visit.supplierInvoiceNumber) missingVisitFields.push('nomor invoice')
  if (!visit.currency || !visit.currency.trim()) missingVisitFields.push('mata uang')
  if (!visit.exchangeRate || visit.exchangeRate <= 0) missingVisitFields.push('kurs')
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
    Boolean(item.targetWarehouseId && item.targetDivisionId)
  )

  for (const item of items) {
    const shape = await itemShape(item)
    const activeTargetKey = (await getMeta<string>(`measureActiveTarget:${item.id}`)) || 'item'
    const itemPhotos = photos.filter(
      (photo) =>
        photo.itemId === item.id &&
        photo.side !== DOCUMENTATION_SIDE &&
        photoTargetKey(photo) === activeTargetKey
    )
    const documentationPhotos = photos.filter(
      (photo) => photo.itemId === item.id && photo.side === DOCUMENTATION_SIDE
    )
    const requirementGroups = photoRequirementGroups(shape)
    const excepted: string[][] = []
    for (const group of requirementGroups) {
      if (await getMeta<boolean>(exceptionKey(item.id, group))) excepted.push(group)
    }
    const measurementRows: LocalMeasurement[] = await listMeasurementsForItem(item.id)
    const measureMethod = item.measureMethod === 'manual' ? 'manual' : 'photo'
    const staleCount =
      measureMethod === 'manual'
        ? 0
        : staleMeasurementKindCount(measurementRows, shape, activeTargetKey)
    const completeness = assessItemCompleteness({
      shape,
      dimensions: item,
      sides: itemPhotos.map((photo) => photo.side),
      staleMeasurementCount: staleCount,
      exceptedPhotoGroups: excepted,
      measureMethod,
    })
    results[item.id] = {
      item,
      shape,
      activeTargetKey,
      completeness,
      exceptedPhotoGroups: completeness.exceptedPhotoGroups,
      staleCount,
      photos: itemPhotos,
      documentationPhotos,
    }
    const itemName = itemDisplayName(item.name, item.variantName)

    if (!item.targetWarehouseId || !item.targetDivisionId) {
      issues.push({
        id: `item:${item.id}:destination`,
        kind: 'destination',
        itemId: item.id,
        focus: 'details',
        label: `${itemName}: gudang/divisi tujuan belum lengkap`,
        action: { type: 'item', itemId: item.id, focus: 'details' },
      })
    }
    if (staleCount > 0) {
      issues.push({
        id: `item:${item.id}:stale`,
        kind: 'stale',
        itemId: item.id,
        focus: 'dimensions',
        label: `${itemName}: ${staleCount} pengukuran perlu diulang karena foto berubah`,
        action: { type: 'item', itemId: item.id, focus: 'dimensions' },
      })
    }
    for (const group of completeness.blockedPhotoGroups) {
      issues.push({
        id: `item:${item.id}:photo:${photoGroupKey(group)}`,
        kind: 'photos',
        itemId: item.id,
        focus: 'photos',
        group,
        label: `${itemName}: foto ukur ${groupLabel(group)} belum ada`,
        detail:
          'Kerja lapangan berisiko tidak bisa diselesaikan setelah meninggalkan pemasok. Ambil foto dengan kartu acuan sejajar/sebidang, atau isi dimensi manual lalu tandai lanjut tanpa foto.',
        action: { type: 'item', itemId: item.id, focus: 'photos' },
      })
    }
    if (completeness.missingDimensions.length > 0) {
      issues.push({
        id: `item:${item.id}:dimensions`,
        kind: 'dimensions',
        itemId: item.id,
        focus: 'dimensions',
        label: `${itemName}: dimensi ${completeness.missingDimensions
          .map(dimensionLabel)
          .join(', ')} belum diisi`,
        detail: completeness.missingDimensions
          .map((kind) => missingDimensionDetail(shape, kind, itemPhotos))
          .join(' '),
        action: { type: 'item', itemId: item.id, focus: 'dimensions' },
      })
    }
  }

  const photosReady = items.every(
    (item) => (results[item.id]?.completeness.blockedPhotoGroups.length ?? 0) === 0
  )
  const dimensionsReady = items.every(
    (item) => (results[item.id]?.completeness.missingDimensions.length ?? 0) === 0
  )
  const staleReady = items.every((item) => (results[item.id]?.staleCount ?? 0) === 0)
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
    { id: 'visit:batch', label: 'Batch terisi', ready: Boolean(visit.batchNumber) },
    { id: 'visit:supplier', label: 'Supplier terisi', ready: Boolean(visit.supplierName) },
    {
      id: 'visit:invoice',
      label: 'Nomor invoice supplier terisi',
      ready: Boolean(visit.supplierInvoiceNumber),
    },
    {
      id: 'visit:exchange',
      label: 'Mata uang dan kurs terisi',
      ready: Boolean(visit.currency?.trim() && visit.exchangeRate && visit.exchangeRate > 0),
    },
    {
      id: 'visit:destination',
      label: 'Tujuan barang terisi',
      ready: Boolean(visit.warehouseId && visit.divisionId),
    },
    { id: 'visit:items', label: 'Minimal satu barang', ready: items.length > 0 },
    {
      id: 'item:dimensions',
      label: 'Dimensi barang lengkap sesuai bentuk',
      ready: dimensionsReady && items.length > 0,
    },
    {
      id: 'item:photos',
      label: 'Foto ukur wajib lengkap (kecuali mode manual)',
      ready: photosReady && items.length > 0,
    },
    {
      id: 'item:stale',
      label: 'Tidak ada pengukuran kedaluwarsa',
      ready: staleReady,
    },
    {
      id: 'item:destination',
      label: 'Gudang & divisi barang lengkap',
      ready: itemWarehouseReady,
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
