export class ExchangeRateError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

type RateResult = {
  base: string
  target: string
  rate: number
  source: string
  fetchedAt: string
  providerDate?: string | null
}

type CacheEntry = RateResult & { expiresAt: number }

const CACHE_TTL_MS = 60 * 60 * 1000
const rateCache = new Map<string, CacheEntry>()

function normalizeCode(value: unknown, label: string) {
  const code = String(value ?? '')
    .trim()
    .toUpperCase()
  if (!/^[A-Z]{3}$/.test(code)) {
    throw new ExchangeRateError(`${label} harus berupa kode mata uang 3 huruf.`)
  }
  return code
}

function publicResult(entry: CacheEntry): RateResult {
  return {
    base: entry.base,
    target: entry.target,
    rate: entry.rate,
    source: entry.source,
    fetchedAt: entry.fetchedAt,
    providerDate: entry.providerDate,
  }
}

export default class ExchangeRateService {
  static async getRate(fromInput: unknown, toInput: unknown = 'IDR'): Promise<RateResult> {
    const base = normalizeCode(fromInput || 'USD', 'Mata uang asal')
    const target = normalizeCode(toInput || 'IDR', 'Mata uang tujuan')

    if (base === target) {
      return {
        base,
        target,
        rate: 1,
        source: 'identity',
        fetchedAt: new Date().toISOString(),
      }
    }

    const key = `${base}:${target}`
    const cached = rateCache.get(key)
    if (cached && cached.expiresAt > Date.now()) {
      return publicResult(cached)
    }

    const result =
      (await this.fetchFrankfurter(base, target)) ?? (await this.fetchOpenErApi(base, target))
    if (!result) {
      throw new ExchangeRateError(
        'Kurs otomatis tidak tersedia saat ini. Isi kurs secara manual.',
        503
      )
    }

    const entry: CacheEntry = {
      base,
      target,
      rate: result.rate,
      source: result.source,
      fetchedAt: new Date().toISOString(),
      providerDate: result.providerDate,
      expiresAt: Date.now() + CACHE_TTL_MS,
    }
    rateCache.set(key, entry)
    return publicResult(entry)
  }

  private static async fetchFrankfurter(base: string, target: string) {
    try {
      const response = await fetch(
        `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(target)}`,
        {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        }
      )
      if (!response.ok) return null
      const payload = (await response.json()) as {
        date?: string
        rates?: Record<string, unknown>
      }
      const rate = Number(payload.rates?.[target])
      if (!Number.isFinite(rate) || rate <= 0) return null
      return { rate, source: 'frankfurter', providerDate: payload.date ?? null }
    } catch {
      return null
    }
  }

  private static async fetchOpenErApi(base: string, target: string) {
    try {
      const response = await fetch(
        `https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`,
        {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(5000),
        }
      )
      if (!response.ok) return null
      const payload = (await response.json()) as {
        result?: string
        time_last_update_utc?: string
        rates?: Record<string, unknown>
      }
      if (payload.result && payload.result !== 'success') return null
      const rate = Number(payload.rates?.[target])
      if (!Number.isFinite(rate) || rate <= 0) return null
      return { rate, source: 'open.er-api', providerDate: payload.time_last_update_utc ?? null }
    } catch {
      return null
    }
  }
}
