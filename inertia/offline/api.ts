import type { BootstrapPayload } from './types'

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

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  const response = await fetch('/api/purchasing/capture/bootstrap', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
  })

  if (response.status === 401) {
    throw new AuthExpiredError()
  }

  if (response.status === 403) {
    throw new BootstrapError('Akun ini tidak punya akses ke pembelian lapangan.', 403)
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new BootstrapError(
      payload.error ?? `Gagal memuat master data (status ${response.status})`,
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

function xsrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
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
  const response = await fetch(url, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': xsrfToken(),
    },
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
    `/api/purchasing/capture/items/${itemId}/photos/${encodeURIComponent(side)}`,
    {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Accept': 'application/json',
        'X-XSRF-TOKEN': xsrfToken(),
      },
      body: form,
    }
  )

  return captureResponse<T>(response)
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
  }
): Promise<CaptureSubmitResponse> {
  const response = await fetch(`/api/purchasing/capture/visits/${visitId}/submit`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-XSRF-TOKEN': xsrfToken(),
    },
    body: JSON.stringify(body),
  })

  return captureResponse<CaptureSubmitResponse>(response)
}
