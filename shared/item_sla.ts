export const ITEM_SLA_MIN_SECONDS = 30
export const ITEM_SLA_MAX_SECONDS = 60

export type ItemSlaState = 'fast' | 'within' | 'over'

export function itemSlaState(elapsedSeconds: number): ItemSlaState {
  const seconds = Math.max(0, Math.floor(Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0))
  if (seconds > ITEM_SLA_MAX_SECONDS) return 'over'
  if (seconds < ITEM_SLA_MIN_SECONDS) return 'fast'
  return 'within'
}

export function formatItemElapsed(seconds: number) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const minutes = Math.floor(total / 60)
  const remainder = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

export function itemSlaStatusLabel(elapsedSeconds: number) {
  const state = itemSlaState(elapsedSeconds)
  if (state === 'over') return 'Lewat target 60 dtk'
  if (state === 'within') return 'Dalam target SLA'
  return 'Lebih cepat dari 30 dtk'
}
