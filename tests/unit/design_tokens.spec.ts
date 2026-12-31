import { test } from '@japa/runner'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { cssVariables, designTokens, type ThemeMode } from '../../shared/design_tokens.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function luminance(hex: string) {
  const value = hex.replace('#', '')
  const channels = [0, 2, 4].map(
    (offset) => Number.parseInt(value.slice(offset, offset + 2), 16) / 255
  )
  const linear = channels.map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  )
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(foreground: string, background: string) {
  const a = luminance(foreground)
  const b = luminance(background)
  const light = Math.max(a, b)
  const dark = Math.min(a, b)
  return (light + 0.05) / (dark + 0.05)
}

function pairsFor(mode: ThemeMode): [string, string, string][] {
  const c = designTokens[mode]
  const pairs: [string, string, string][] = [
    ['Teks pada latar', c.text, c.bg],
    ['Teks pada permukaan', c.text, c.surface],
    ['Teks redup pada latar', c.muted, c.bg],
    ['Teks redup pada permukaan', c.muted, c.surface],
    ['Aksi pada permukaan', c.primary, c.surface],
    ['Aksi pada aksi lembut', c.primary, c.primarySoft],
    ['Teks tombol aksi', c.actionText, c.actionBg],
    ['Teks di atas aksi', c.onPrimary, c.primary],
    ['Teks tombol bahaya', c.onDanger, c.danger],
    ['Sukses pada permukaan', c.success, c.surface],
    ['Peringatan pada permukaan', c.warning, c.surface],
    ['Bahaya pada permukaan', c.danger, c.surface],
    ['Info pada permukaan', c.info, c.surface],
  ]
  for (const [tone, pair] of Object.entries(c.tones) as [string, { fg: string; bg: string }][]) {
    pairs.push([`Pill ${tone}`, pair.fg, pair.bg])
  }
  return pairs
}

// Field app/PWA/APK dipisahkan total dan memakai styling lapangan 5.1 sendiri.
const cssFiles = ['inertia/css/app.css']

test('palet terang dan gelap lulus kontras WCAG AA 4,5:1', ({ assert }) => {
  for (const mode of ['light', 'dark'] as ThemeMode[]) {
    for (const [label, fg, bg] of pairsFor(mode)) {
      const ratio = contrast(fg, bg)
      assert.isAtLeast(
        ratio,
        4.5,
        `${mode} ${label} (${fg} di atas ${bg}) hanya ${ratio.toFixed(2)}:1`
      )
    }
  }
})

test('semua custom property CSS tersedia di kedua mode', ({ assert }) => {
  const tokenNames = new Set([
    ...Object.keys(cssVariables('light')),
    ...Object.keys(cssVariables('dark')),
  ])
  const structural = [
    /^--sans$/,
    /^--mono$/,
    /^--space-/,
    /^--text-/,
    /^--duration-/,
    /^--ease-/,
    /^--radius/,
    /^--camera-guide-/,
    /^--shadow/,
    /^--focus$/,
  ]
  const missing = new Set<string>()
  for (const file of cssFiles) {
    const css = readFileSync(path.join(root, file), 'utf8')
    for (const match of css.matchAll(/var\((--[a-z0-9-]+)/g)) {
      const name = match[1]
      if (tokenNames.has(name)) continue
      if (structural.some((pattern) => pattern.test(name))) continue
      missing.add(`${name} (${file})`)
    }
  }
  assert.deepEqual([...missing], [])
})

test('tema AntD membaca token tanpa nilai warna duplikat', ({ assert }) => {
  const themeSource = readFileSync(path.join(root, 'inertia/lib/theme.ts'), 'utf8')
  assert.notMatch(themeSource, /#[0-9a-f]{3,8}/i)
})

test('CSS tidak membawa serif, glass, atau blur latar', ({ assert }) => {
  for (const file of cssFiles) {
    const css = readFileSync(path.join(root, file), 'utf8')
    assert.notInclude(css, 'var(--serif)', `${file} masih memakai serif`)
    assert.notInclude(css, 'backdrop-filter:', `${file} masih memakai backdrop-filter`)
    assert.notMatch(css, /--glass-/, `${file} masih memakai variabel glass`)
  }
})
