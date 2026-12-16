import {
  targetKey,
  targetLabel,
  type MeasureKind,
  type MeasureTargetKind,
} from '@shared/measure/workflow'
import { getMeta, setMeta, type LocalMeasurement } from './store'

export type MeasurementTarget = {
  kind: MeasureTargetKind
  name: string | null
  key: string
  label: string
}

export type MeasurementSet = {
  key: string
  target: MeasurementTarget
  shape: LocalMeasurement['shape']
  measurements: Partial<Record<MeasureKind, LocalMeasurement>>
  updatedAt: number
}

const MEASURE_KINDS = new Set<string>(['length', 'width', 'height', 'diameter'])

export function measurementTarget(row: LocalMeasurement): MeasurementTarget {
  const rawKind = row.points?.targetKind
  const kind: MeasureTargetKind = rawKind === 'package' || rawKind === 'part' ? rawKind : 'item'
  const name = kind === 'part' ? (row.points?.targetName ?? '').trim() || null : null
  return { kind, name, key: targetKey(kind, name), label: targetLabel(kind, name) }
}

export function groupMeasurementSets(rows: LocalMeasurement[]): MeasurementSet[] {
  const groups = new Map<
    string,
    {
      target: MeasurementTarget
      shape: LocalMeasurement['shape']
      rows: LocalMeasurement[]
      updatedAt: number
    }
  >()

  for (const row of rows) {
    if (row.stale || !MEASURE_KINDS.has(row.kind)) continue
    const target = measurementTarget(row)
    const existing = groups.get(target.key) ?? {
      target,
      shape: row.shape,
      rows: [],
      updatedAt: 0,
    }
    if (row.updatedAt >= existing.updatedAt) {
      existing.shape = row.shape
      existing.updatedAt = row.updatedAt
    }
    existing.rows.push(row)
    groups.set(target.key, existing)
  }

  return [...groups.values()]
    .map((group) => {
      const measurements: Partial<Record<MeasureKind, LocalMeasurement>> = {}
      for (const row of group.rows) {
        const kind = row.kind as MeasureKind
        const current = measurements[kind]
        if (!current || row.updatedAt >= current.updatedAt) measurements[kind] = row
      }
      return {
        key: group.target.key,
        target: group.target,
        shape: group.shape,
        measurements,
        updatedAt: group.updatedAt,
      }
    })
    .sort((left, right) => right.updatedAt - left.updatedAt)
}

export async function getActiveTargetKey(itemId: string): Promise<string | null> {
  const key = await getMeta<string>(`measureActiveTarget:${itemId}`)
  return typeof key === 'string' && key ? key : null
}

export async function setActiveTargetKey(itemId: string, key: string): Promise<void> {
  await setMeta(`measureActiveTarget:${itemId}`, key)
}

export function activeSetRows(
  rows: LocalMeasurement[],
  activeKey: string | null
): LocalMeasurement[] {
  const sets = groupMeasurementSets(rows)
  if (sets.length === 0) return []
  const active = (activeKey ? sets.find((set) => set.key === activeKey) : null) ?? sets[0]
  return Object.values(active.measurements).filter((row): row is LocalMeasurement => Boolean(row))
}

export function setValues(set: MeasurementSet): Partial<Record<MeasureKind, number>> {
  const values: Partial<Record<MeasureKind, number>> = {}
  for (const kind of ['length', 'width', 'height', 'diameter'] as MeasureKind[]) {
    const row = set.measurements[kind]
    if (!row) continue
    const value = row.correctedMm ?? row.measuredMm
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) values[kind] = value
  }
  return values
}
