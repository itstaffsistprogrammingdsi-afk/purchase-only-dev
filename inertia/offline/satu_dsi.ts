import { BootstrapError, type MobileLoginResponse } from './api'
import { apiUrl, webUrl } from './runtime'

const PENDING_KEY = 'purchase-field-satu-dsi-pending'
const PENDING_TTL_MS = 10 * 60 * 1000

type PendingLogin = {
  state: string
  verifier: string
  createdAt: number
}

export type MobileAuthConfig = {
  keycloakEnabled: boolean
}

function base64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function randomToken(bytes = 32) {
  const values = new Uint8Array(bytes)
  crypto.getRandomValues(values)
  return base64Url(values)
}

async function pkceChallenge(verifier: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

export async function fetchMobileAuthConfig(): Promise<MobileAuthConfig> {
  const response = await fetch(apiUrl('/api/mobile/auth-config'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new BootstrapError('Gagal memeriksa metode login Satu DSI.', response.status)
  }
  const payload = (await response.json()) as { keycloakEnabled?: unknown }
  return { keycloakEnabled: payload.keycloakEnabled === true }
}

export function readPendingSatuDsi(): PendingLogin | null {
  try {
    const raw = localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingLogin>
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.verifier !== 'string' ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > PENDING_TTL_MS
    ) {
      localStorage.removeItem(PENDING_KEY)
      return null
    }
    return { state: parsed.state, verifier: parsed.verifier, createdAt: parsed.createdAt }
  } catch {
    return null
  }
}

export function clearPendingSatuDsi() {
  try {
    localStorage.removeItem(PENDING_KEY)
  } catch {
    // Storage bisa tidak tersedia; tidak menghalangi percobaan login berikutnya.
  }
}

export async function startSatuDsiLogin(): Promise<void> {
  const state = randomToken(24)
  const verifier = randomToken(48)
  const challenge = await pkceChallenge(verifier)
  const pending: PendingLogin = { state, verifier, createdAt: Date.now() }
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  const url = new URL(webUrl('/auth/mobile/keycloak'), window.location.origin)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', challenge)
  window.location.assign(url.toString())
}

export async function exchangeSatuDsiCode(
  code: string,
  codeVerifier: string,
  deviceName: string
): Promise<MobileLoginResponse> {
  const response = await fetch(apiUrl('/api/mobile/keycloak/exchange'), {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code, codeVerifier, deviceName }),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new BootstrapError(
      payload.error ?? 'Login Satu DSI gagal. Silakan coba lagi.',
      response.status
    )
  }
  return (await response.json()) as MobileLoginResponse
}
