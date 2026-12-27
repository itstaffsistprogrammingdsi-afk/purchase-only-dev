/**
 * Perbedaan runtime antara PWA web (same-origin, sesi cookie) dan APK
 * (bundled assets, origin lokal, bearer token).
 */
const configuredBase = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''
const configuredMode = (import.meta.env.VITE_APP_MODE as string | undefined) ?? ''

export const API_BASE = configuredBase.replace(/\/$/, '')
export const NATIVE_APP = import.meta.env.VITE_NATIVE_APP === 'true'

/**
 * Dua APK dibangun dari kode yang sama dengan mode berbeda:
 * - online: langsung ke server, tanpa penyimpanan/antrean offline.
 * - offline: cadangan lokal + sinkronisasi saat online.
 */
export type AppMode = 'online' | 'offline'
export const APP_MODE: AppMode = configuredMode === 'online' ? 'online' : 'offline'
export const ONLINE_MODE = APP_MODE === 'online'
export const OFFLINE_MODE = APP_MODE === 'offline'
export const MODE_LABEL = NATIVE_APP
  ? ONLINE_MODE
    ? 'APK Online'
    : 'APK Offline'
  : 'Mode Lapangan'
export const PLATFORM_LABEL = NATIVE_APP ? MODE_LABEL : 'Web/PWA'

const TOKEN_KEY = 'purchase-field-api-token'
const DEVICE_KEY = 'purchase-field-device-name'

export function apiUrl(path: string) {
  return `${API_BASE}${path}`
}

/**
 * URL halaman web aplikasi utama. Di web/PWA cukup relatif ke origin yang
 * sama; di APK aset dibundel dari origin lokal sehingga link harus memakai
 * base server absolut agar tidak jatuh kembali ke shell offline lokal.
 */
export function webUrl(path: string) {
  return API_BASE ? `${API_BASE}${path}` : path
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
