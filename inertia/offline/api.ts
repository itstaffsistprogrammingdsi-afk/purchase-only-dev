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
