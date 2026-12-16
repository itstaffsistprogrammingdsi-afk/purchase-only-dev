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
