import { apiUrl, NATIVE_APP, readToken } from './runtime'
import type { BootstrapPayload, BootstrapUser } from './types'

export class AuthExpiredError extends Error {
  constructor() {
    super('Sesi masuk berakhir. Masuk kembali saat perangkat online.')
  }
}

export class BootstrapError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message)
  }
}

function xsrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

/**
 * Web memakai cookie sesi + token CSRF. APK memakai bearer token karena
 * asetnya dibundel dan origin-nya bukan origin server.
 */
function requestHeaders(extra: Record<string, string> = {}): Record<string, string> {
  if (NATIVE_APP) {
    const token = readToken()
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra
  }

  return { ...extra, 'X-XSRF-TOKEN': xsrfToken() }
}

function requestInit(method: string, extraHeaders: Record<string, string> = {}): RequestInit {
  return {
    method,
    headers: requestHeaders(extraHeaders),
    credentials: NATIVE_APP ? 'omit' : 'same-origin',
  }
}

/**
 * Web memakai route capture biasa; APK memakai route mobile yang sama dengan
 * guard token. Path lain (mis. master data) tidak dipakai di APK.
 */
function captureUrl(path: string) {
  return NATIVE_APP ? path.replace('/api/purchasing', '/api/mobile') : path
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  const response = await fetch(apiUrl(captureUrl('/api/purchasing/capture/bootstrap')), {
    ...requestInit('GET', { Accept: 'application/json' }),
    cache: 'no-store',
  })

  if (response.status === 401) {
    throw new AuthExpiredError()
  }

  if (response.status === 403) {
    throw new BootstrapError('Akun ini tidak punya akses ke aplikasi pembelian lapangan.', 403)
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new BootstrapError(
      payload.error ?? `Gagal memuat data master (status ${response.status})`,
      response.status
    )
  }

  return (await response.json()) as BootstrapPayload
}

export class CaptureApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public current?: Record<string, unknown>
  ) {
    super(message)
  }
}

async function captureResponse<T>(response: Response): Promise<T> {
  if (response.status === 401) throw new AuthExpiredError()

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new CaptureApiError(
      payload.error ?? `Sinkronisasi gagal (status ${response.status})`,
      response.status,
      payload.current
    )
  }

  return (await response.json()) as T
}

export async function putJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(apiUrl(captureUrl(url)), {
    ...requestInit('PUT', {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify(body),
  })

  return captureResponse<T>(response)
}

export async function uploadPhoto<T>(
  itemId: string,
  side: string,
  photoId: string,
  blob: Blob
): Promise<T> {
  const form = new FormData()
  form.append('id', photoId)
  form.append('file', blob, `${side}.jpg`)

  const response = await fetch(
    apiUrl(
      captureUrl(`/api/purchasing/capture/items/${itemId}/photos/${encodeURIComponent(side)}`)
    ),
    {
      ...requestInit('PUT', { Accept: 'application/json' }),
      body: form,
    }
  )

  return captureResponse<T>(response)
}

export type ProductImageSearchResult = {
  provider: string | null
  matches: {
    productId: string
    code: string | null
    name: string
    imageUrl?: string | null
    score: number
    matchType: 'exact' | 'near' | 'visual'
    source: 'product_image' | 'capture_photo'
    imageId: string
  }[]
}

export async function searchProductsByImage(blob: Blob): Promise<ProductImageSearchResult> {
  const form = new FormData()
  form.append('file', blob, 'cari-produk.jpg')
  const url = NATIVE_APP
    ? apiUrl('/api/mobile/products/image-search')
    : apiUrl('/api/master/products/image-search')
  const response = await fetch(url, {
    ...requestInit('POST', { Accept: 'application/json' }),
    body: form,
  })

  if (response.status === 401) throw new AuthExpiredError()

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new CaptureApiError(
      payload.error ??
        payload.message ??
        `Pencarian produk dari foto gagal (status ${response.status})`,
      response.status
    )
  }

  return (await response.json()) as ProductImageSearchResult
}

export type CaptureSubmitBlocker = {
  type: string
  message: string
  itemId?: string
  requestId?: string
  productId?: string
}

export type CaptureSubmitResponse = {
  status: string
  linkId?: string
  supplierPurchaseId?: string | null
  purchaseBatchId?: string | null
  supplierId?: string | null
  details?: { captureItemId: string; purchaseDetailId: string; code: string }[]
  blockers?: CaptureSubmitBlocker[]
  fieldFinalizedAt?: string | null
  message?: string
}

export async function submitCapturedVisit(
  visitId: string,
  body: {
    clientMutationId: string
    deviceId?: string
    fieldFinalizedAt: string
    version: number
    resume?: boolean
  }
): Promise<CaptureSubmitResponse> {
  const response = await fetch(
    apiUrl(captureUrl(`/api/purchasing/capture/visits/${visitId}/submit`)),
    {
      ...requestInit('POST', {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      }),
      body: JSON.stringify(body),
    }
  )

  return captureResponse<CaptureSubmitResponse>(response)
}

export type MobileLoginResponse = {
  token: string
  expiresAt: string | null
  user: BootstrapUser
}

export async function mobileLogin(
  username: string,
  password: string,
  deviceName: string
): Promise<MobileLoginResponse> {
  const response = await fetch(apiUrl('/api/mobile/login'), {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username, password, deviceName }),
  })

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new BootstrapError(payload.error ?? 'Gagal masuk. Periksa koneksi.', response.status)
  }

  return (await response.json()) as MobileLoginResponse
}

export async function fetchExchangeRate(
  from: string,
  to = 'IDR'
): Promise<{ rate: number; source: string }> {
  const response = await fetch(
    apiUrl(`/api/exchange-rate?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    }
  )
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(payload.error ?? 'Kurs otomatis tidak tersedia. Isi kurs manual.')
  }
  const payload = (await response.json()) as { rate?: unknown; source?: unknown }
  const rate = Number(payload.rate)
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('Kurs otomatis tidak valid. Isi kurs manual.')
  }
  return { rate, source: payload.source ? String(payload.source) : 'auto' }
}

export async function mobileLogout(): Promise<void> {
  const token = readToken()
  if (!token) return

  await fetch(apiUrl('/api/mobile/logout'), {
    method: 'POST',
    credentials: 'omit',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  }).catch(() => undefined)
}
