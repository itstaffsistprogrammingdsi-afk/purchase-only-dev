/**
 * Perbedaan runtime antara PWA web (same-origin, sesi cookie) dan APK
 * (bundled assets, origin lokal, bearer token).
 */
const configuredBase = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export const API_BASE = configuredBase.replace(/\/$/, '')
export const NATIVE_APP = import.meta.env.VITE_NATIVE_APP === 'true'

const TOKEN_KEY = 'purchase-field-api-token'
const DEVICE_KEY = 'purchase-field-device-name'

export function apiUrl(path: string) {
  return `${API_BASE}${path}`
}

export function readToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage can be unavailable; the app then asks for login again.
  }
}

export function readDeviceName(): string {
  try {
    return localStorage.getItem(DEVICE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function writeDeviceName(name: string) {
  try {
    localStorage.setItem(DEVICE_KEY, name)
  } catch {
    // Ignored; device name is only a label for the token.
  }
}
