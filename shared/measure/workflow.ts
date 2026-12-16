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

export type PhotoSideRequirement = 'required' | 'satisfied' | 'optional'

export function photoSideRequirement(
  shape: ShapeKind,
  sides: string[],
  side: string
): PhotoSideRequirement {
  const available = new Set(sides.map((item) => String(item).toLowerCase()))
  const target = String(side).toLowerCase()
  const groups = photoRequirementGroups(shape).filter((group) => group.includes(target))
  if (groups.length === 0) return 'optional'
  if (available.has(target)) return 'satisfied'
  const missingGroup = groups.some((group) => group.every((item) => !available.has(item)))
  return missingGroup ? 'required' : 'optional'
}
