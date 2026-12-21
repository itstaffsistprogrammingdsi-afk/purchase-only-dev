import type { ShapeKind } from './shapes.js'

export type MeasureTargetKind = 'item' | 'package' | 'part'
export type MeasureKind = 'length' | 'width' | 'height' | 'diameter'

export function dimensionLabel(kind: MeasureKind): string {
  if (kind === 'length') return 'Panjang'
  if (kind === 'width') return 'Lebar'
  if (kind === 'height') return 'Tinggi'
  return 'Diameter'
}

export function kindsForShape(shape: ShapeKind): MeasureKind[] {
  if (shape === 'sphere') return ['diameter']
  if (shape === 'cylinder') return ['diameter', 'height']
  return ['length', 'width', 'height']
}

export function targetKey(kind: MeasureTargetKind, name?: string | null): string {
  if (kind === 'part') {
    const clean = String(name ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase()
    return `part:${clean}`
  }
  return kind
}

export function targetLabel(kind: MeasureTargetKind, name?: string | null): string {
  if (kind === 'package') return 'Kemasan'
  if (kind === 'part') {
    const clean = String(name ?? '').trim()
    return clean ? `Bagian: ${clean}` : 'Bagian set'
  }
  return 'Barang'
}

/**
 * Kelompok sisi foto minimum yang berguna untuk mengukur tiap bentuk.
 * Setiap grup adalah "salah satu dari"; semua grup harus terpenuhi.
 */
export function photoRequirementGroups(shape: ShapeKind): string[][] {
  if (shape === 'sphere') {
    return [['front', 'back', 'left', 'right', 'top', 'bottom']]
  }
  if (shape === 'cylinder') {
    return [
      ['front', 'back', 'left', 'right'],
      ['top', 'bottom'],
    ]
  }
  return [
    ['top', 'bottom'],
    ['front', 'back', 'left', 'right'],
  ]
}

export function photoRequirementSatisfied(shape: ShapeKind, sides: string[]): boolean {
  const available = new Set(sides.map((side) => String(side).toLowerCase()))
  return photoRequirementGroups(shape).every((group) => group.some((side) => available.has(side)))
}

export function orderedPhotoSides(shape: ShapeKind): string[] {
  const groups = photoRequirementGroups(shape)
  const ordered: string[] = []
  const add = (side: string) => {
    if (!ordered.includes(side)) ordered.push(side)
  }
  for (const group of groups) add(group[0])
  for (const group of groups) {
    for (const side of group.slice(1)) add(side)
  }
  for (const side of ['top', 'bottom', 'left', 'right', 'front', 'back']) add(side)
  return ordered
}

export type PhotoSideRequirement = 'required' | 'satisfied' | 'optional'

export function photoSideRequirement(
  shape: ShapeKind,
  sides: string[],
  side: string
): PhotoSideRequirement {
  const available = new Set(sides.map((item) => String(item).toLowerCase()))
  const target = String(side).toLowerCase()
  const group = photoRequirementGroups(shape).find((items) => items.includes(target))
  if (!group) return 'optional'
  if (available.has(target)) return 'satisfied'
  if (group.some((item) => available.has(item))) return 'optional'
  return group[0] === target ? 'required' : 'optional'
}

const PHOTO_SIDE_NAMES = new Set(['top', 'bottom', 'front', 'back', 'left', 'right'])

export type ItemDimensions = {
  lengthMm?: number | null
  widthMm?: number | null
  heightMm?: number | null
  diameterMm?: number | null
}

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function missingDimensions(shape: ShapeKind, dimensions: ItemDimensions): MeasureKind[] {
  return kindsForShape(shape).filter((kind) => !positive(dimensions[`${kind}Mm`]))
}

export function dimensionsComplete(shape: ShapeKind, dimensions: ItemDimensions): boolean {
  return missingDimensions(shape, dimensions).length === 0
}

/**
 * Bentuk cadangan untuk data lama yang belum menyimpan bentuk barang.
 * Diameter tanpa sisi kotak dianggap tabung bila ada tinggi, atau bola.
 */
export function inferShapeFromDimensions(dimensions: ItemDimensions): ShapeKind {
  const hasDiameter = positive(dimensions.diameterMm)
  const hasBoxSide = positive(dimensions.lengthMm) || positive(dimensions.widthMm)
  if (hasDiameter && !hasBoxSide) {
    return positive(dimensions.heightMm) ? 'cylinder' : 'sphere'
  }
  return 'box'
}

export function photoGroupKey(group: string[]): string {
  return group
    .map((side) => String(side).toLowerCase())
    .slice()
    .sort()
    .join('+')
}

export function missingPhotoGroups(shape: ShapeKind, sides: string[]): string[][] {
  const available = new Set(sides.map((side) => String(side).toLowerCase()))
  return photoRequirementGroups(shape).filter(
    (group) => !group.some((side) => available.has(side.toLowerCase()))
  )
}

/**
 * Dimensi yang benar-benar dapat diisi mode presisi dari sebuah sisi foto.
 * Sisi tegak kiri/kanan kini juga mengisi tinggi agar konsisten dengan janji
 * "sisi pengganti depan" pada photoRequirementGroups().
 */
export function dimensionKindsForPhotoSide(shape: ShapeKind, side: string): MeasureKind[] {
  const normalized = String(side).toLowerCase()
  if (!PHOTO_SIDE_NAMES.has(normalized)) return []
  if (shape === 'sphere') return ['diameter']
  if (shape === 'cylinder') {
    return normalized === 'top' || normalized === 'bottom' ? ['diameter'] : ['diameter', 'height']
  }
  if (normalized === 'top' || normalized === 'bottom') return ['length', 'width']
  if (normalized === 'left' || normalized === 'right') return ['width', 'height']
  return ['length', 'height']
}

export function preciseDimensionValuesForSide(
  shape: ShapeKind,
  side: string,
  widthMm: number,
  heightMm: number
): Partial<Record<MeasureKind, number>> {
  const normalized = String(side).toLowerCase()
  if (shape === 'sphere') return { diameter: (widthMm + heightMm) / 2 }
  if (shape === 'cylinder') {
    return normalized === 'top' || normalized === 'bottom'
      ? { diameter: widthMm }
      : { diameter: widthMm, height: heightMm }
  }
  if (normalized === 'left' || normalized === 'right') {
    return { width: widthMm, height: heightMm }
  }
  if (normalized === 'top' || normalized === 'bottom') {
    return { length: widthMm, width: heightMm }
  }
  return { length: widthMm, height: heightMm }
}

export type MeasurementStaleLike = {
  kind: string
  stale?: boolean | null
  updatedAt?: number | null
  points?: { targetKind?: string | null; targetName?: string | null } | null
}

/**
 * Target key for a stored measurement row, without depending on offline store
 * types. Rows from older versions without target metadata default to `item`.
 */
export function measurementTargetKey(points?: MeasurementStaleLike['points']): string {
  const rawKind = points?.targetKind
  const kind: MeasureTargetKind = rawKind === 'package' || rawKind === 'part' ? rawKind : 'item'
  const name = kind === 'part' ? String(points?.targetName ?? '').trim() || null : null
  return targetKey(kind, name)
}

/**
 * Count stale measurements that are still the latest evidence for a relevant
 * dimension and active target of the current shape. Stale rows superseded by a
 * newer measurement (e.g. after re-taking a photo and re-measuring) or left
 * over from an irrelevant shape/target must not block completion.
 */
export function staleMeasurementKindCount(
  rows: MeasurementStaleLike[],
  shape: ShapeKind,
  activeTargetKey?: string | null
): number {
  const relevant = new Set<MeasureKind>(kindsForShape(shape))
  const latest = new Map<MeasureKind, MeasurementStaleLike>()

  for (const row of rows) {
    const kind = row.kind as MeasureKind
    if (!relevant.has(kind)) continue
    if (activeTargetKey && measurementTargetKey(row.points) !== activeTargetKey) continue

    const current = latest.get(kind)
    if (!current) {
      latest.set(kind, row)
      continue
    }

    const rowTime = row.updatedAt ?? 0
    const currentTime = current.updatedAt ?? 0
    if (rowTime > currentTime || (rowTime === currentTime && !row.stale)) {
      latest.set(kind, row)
    }
  }

  let stale = 0
  for (const row of latest.values()) {
    if (row.stale) stale += 1
  }
  return stale
}

export type MeasureMethod = 'photo' | 'manual'

export type ItemCompletenessInput = {
  shape: ShapeKind
  dimensions: ItemDimensions
  sides: string[]
  staleMeasurementCount?: number
  exceptedPhotoGroups?: string[][]
  measureMethod?: MeasureMethod
}

export type ItemCompleteness = {
  missingDimensions: MeasureKind[]
  missingPhotoGroups: string[][]
  exceptedPhotoGroups: string[][]
  blockedPhotoGroups: string[][]
  staleMeasurementCount: number
  photoStatus: 'complete' | 'needs_photo' | 'excepted' | 'manual'
  status: 'complete' | 'needs_photo' | 'needs_dimensions' | 'needs_remeasure'
  measureMethod: MeasureMethod
  ready: boolean
}

export function assessItemCompleteness(input: ItemCompletenessInput): ItemCompleteness {
  const measureMethod: MeasureMethod = input.measureMethod === 'manual' ? 'manual' : 'photo'
  const missingDims = missingDimensions(input.shape, input.dimensions)
  if (measureMethod === 'manual') {
    return {
      missingDimensions: missingDims,
      missingPhotoGroups: [],
      exceptedPhotoGroups: [],
      blockedPhotoGroups: [],
      staleMeasurementCount: 0,
      photoStatus: 'manual',
      status: missingDims.length > 0 ? 'needs_dimensions' : 'complete',
      measureMethod,
      ready: missingDims.length === 0,
    }
  }
  const missingGroups = missingPhotoGroups(input.shape, input.sides)
  const exceptedKeys = new Set(
    (input.exceptedPhotoGroups ?? []).map((group) => photoGroupKey(group))
  )
  const excepted = missingGroups.filter((group) => exceptedKeys.has(photoGroupKey(group)))
  const blocked = missingGroups.filter((group) => !exceptedKeys.has(photoGroupKey(group)))
  const staleCount = Math.max(0, input.staleMeasurementCount ?? 0)
  const photoStatus: ItemCompleteness['photoStatus'] =
    missingGroups.length === 0 ? 'complete' : blocked.length === 0 ? 'excepted' : 'needs_photo'
  const status: ItemCompleteness['status'] =
    staleCount > 0
      ? 'needs_remeasure'
      : missingGroups.length > 0
        ? 'needs_photo'
        : missingDims.length > 0
          ? 'needs_dimensions'
          : 'complete'
  return {
    missingDimensions: missingDims,
    missingPhotoGroups: missingGroups,
    exceptedPhotoGroups: excepted,
    blockedPhotoGroups: blocked,
    staleMeasurementCount: staleCount,
    photoStatus,
    status,
    measureMethod,
    ready: missingDims.length === 0 && blocked.length === 0 && staleCount === 0,
  }
}
