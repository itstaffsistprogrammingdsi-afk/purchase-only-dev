export * from '@shared/design_tokens'

import { cssVariables, type ThemeMode } from '@shared/design_tokens'

/** Terapkan token ke elemen dokumen; dipanggil web dan field app saat boot/ganti tema. */
export function applyDesignTokens(
  mode: ThemeMode,
  target?: { style: CSSStyleDeclaration } | null
): void {
  if (typeof document === 'undefined') return
  const element = target ?? document.documentElement
  for (const [name, value] of Object.entries(cssVariables(mode))) {
    element.style.setProperty(name, value)
  }
}
