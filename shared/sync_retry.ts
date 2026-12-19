export type SyncFailureKind = 'auth' | 'transient' | 'conflict' | 'permanent'

export const SYNC_RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 300_000] as const

/**
 * Jeda exponential backoff dengan jitter ±10%. `attempt` adalah jumlah
 * percobaan gagal yang sudah terjadi (mulai dari 1).
 */
export function backoffDelayMs(attempt: number, random = 0.5): number {
  const index = Math.min(Math.max(Math.floor(attempt), 1), SYNC_RETRY_DELAYS_MS.length) - 1
  const base = SYNC_RETRY_DELAYS_MS[index]
  const jitter = 1 + (Math.min(Math.max(random, 0), 1) - 0.5) * 0.2
  return Math.round(base * jitter)
}

function statusOf(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  const status = (error as { status?: unknown }).status
  return typeof status === 'number' && Number.isFinite(status) ? status : null
}

export function classifySyncFailure(error: unknown): SyncFailureKind {
  const status = statusOf(error)
  if (status === null) return 'transient'
  if (status === 401 || status === 403) return 'auth'
  if (status === 409) return 'conflict'
  if (status === 408 || status === 429 || status >= 500) return 'transient'
  return 'permanent'
}

export function isAutoRetryable(kind: SyncFailureKind) {
  return kind === 'transient'
}
