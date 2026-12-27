import { NATIVE_APP } from './runtime'

export type AppTheme = 'light' | 'dark'

const STORAGE_KEY = 'dsi-purchase-theme'

export function systemTheme(): AppTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function readStoredTheme(): AppTheme | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function resolveInitialTheme(): AppTheme {
  const stored = readStoredTheme()
  if (stored) return stored
  // APK memakai tema terang sebagai default meskipun perangkat memakai mode gelap.
  return NATIVE_APP ? 'light' : systemTheme()
}

export function applyTheme(theme: AppTheme) {
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.content = theme === 'dark' ? '#14110f' : '#141c27'
}

export function storeTheme(theme: AppTheme) {
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Tema tetap berlaku untuk sesi ini meski storage diblokir.
  }
}
