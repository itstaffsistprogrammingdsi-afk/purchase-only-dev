/*
 * Audit UI v3: screenshot + pengukuran ringan terhadap aplikasi berjalan.
 * Jalankan server dev dengan purchase_test, lalu:
 *   AUDIT_BASE=http://127.0.0.1:3335 AUDIT_USER=ci-superadmin AUDIT_PASS=audit-password \
 *   node tests/e2e/ui_audit_v3.cjs
 */
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:3335'
const USER = process.env.AUDIT_USER || 'ci-superadmin'
const PASS = process.env.AUDIT_PASS || 'audit-password'
const OUT = process.env.AUDIT_OUT
  ? path.resolve(__dirname, '../../', process.env.AUDIT_OUT)
  : path.resolve(__dirname, '../../docs/ui-audit-v3-screenshots/after')

const PAGES = [
  { path: '/dashboard', name: 'dashboard' },
  { path: '/purchase-requests', name: 'purchase-requests' },
  { path: '/purchase-batches', name: 'purchase-batches' },
  { path: '/supplier-purchases', name: 'supplier-purchases' },
  { path: '/purchase-tracking', name: 'purchase-tracking' },
  { path: '/marking-codes', name: 'marking-codes' },
  { path: '/master-data', name: 'master-data' },
  { path: '/reconciliation', name: 'reconciliation' },
  { path: '/audit-events', name: 'audit-events' },
]

const VIEWPORTS = [
  { width: 360, height: 800, label: '360' },
  { width: 390, height: 844, label: '390' },
  { width: 768, height: 1024, label: '768' },
  { width: 1440, height: 900, label: '1440' },
]

const THEMES = ['light', 'dark']
const runtime = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  pages: [],
  overflow: [],
  offenders: [],
}

function measure() {
  const result = { overflow: 0, smallFonts: [], smallTargets: [], unnamedControls: [] }
  result.overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth)

  const isVisible = (el) => {
    const rect = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none' &&
      rect.bottom >= -20 &&
      rect.top <= window.innerHeight + 200
    )
  }

  const textHosts = document.querySelectorAll(
    'p, span, strong, em, li, td, th, label, div, small, h1, h2, h3, h4'
  )
  const seen = new Set()
  for (const el of textHosts) {
    if (seen.has(el) || !isVisible(el)) continue
    const hasOwnText = [...el.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0
    )
    if (!hasOwnText) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (size < 13) {
      seen.add(el)
      if (result.smallFonts.length < 8) {
        result.smallFonts.push({
          text: (el.textContent || '').trim().slice(0, 50),
          size,
          cls: el.className && String(el.className).slice(0, 60),
        })
      }
    }
  }

  for (const el of document.querySelectorAll(
    'button, a[href], input, select, textarea, [role="button"], summary'
  )) {
    if (!isVisible(el)) continue
    const wrapper =
      el.tagName === 'INPUT' && el.closest
        ? el.closest(
            '.ant-input-affix-wrapper, .ant-input-number, .ant-select, .ant-picker, .ant-input-search'
          )
        : null
    const target = wrapper || el
    if (!isVisible(target)) continue
    const rect = target.getBoundingClientRect()
    if (rect.width < 43.6 || rect.height < 43.6) {
      if (result.smallTargets.length < 12) {
        result.smallTargets.push({
          tag: el.tagName.toLowerCase(),
          text: (
            el.getAttribute('aria-label') ||
            el.getAttribute('placeholder') ||
            el.textContent ||
            ''
          )
            .trim()
            .slice(0, 40),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
          cls: el.className && String(el.className).slice(0, 60),
        })
      }
    }
  }

  for (const el of document.querySelectorAll('button, a[href], input, select, textarea')) {
    if (!isVisible(el)) continue
    const label =
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.textContent?.trim() ||
      el.getAttribute('placeholder') ||
      ''
    const associatedLabel =
      el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()
    if (!label && !associatedLabel) {
      if (result.unnamedControls.length < 8) {
        result.unnamedControls.push({
          tag: el.tagName.toLowerCase(),
          cls: el.className && String(el.className).slice(0, 60),
        })
      }
    }
  }

  return result
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: VIEWPORTS[3], deviceScaleFactor: 1 })
  const page = await context.newPage()

  const consoleErrors = []
  page.on('pageerror', (err) => consoleErrors.push(String(err)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })

  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('#username', USER)
  await page.fill('#password', PASS)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await page.waitForURL('**/dashboard', { timeout: 15000 })
  await page.waitForTimeout(800)

  for (const theme of THEMES) {
    await context.addCookies([{ name: 'app_theme', value: theme, domain: '127.0.0.1', path: '/' }])
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      for (const entry of PAGES) {
        consoleErrors.length = 0
        await page.goto(`${BASE}${entry.path}`, { waitUntil: 'domcontentloaded' })
        await page.waitForTimeout(500)
        // wait for main content
        await page
          .locator('.page-header, .page, main')
          .first()
          .waitFor({ timeout: 8000 })
          .catch(() => undefined)
        await page.waitForTimeout(250)
        const file = `${entry.name}-${viewport.label}-${theme}.jpg`
        await page.screenshot({
          path: path.join(OUT, file),
          type: 'jpeg',
          quality: 78,
          fullPage: true,
        })
        const m = await page.evaluate(measure)
        runtime.pages.push({
          page: entry.path,
          viewport: viewport.label,
          theme,
          overflow: m.overflow,
          smallFonts: m.smallFonts.length,
          smallTargets: m.smallTargets.length,
          unnamedControls: m.unnamedControls.length,
          consoleErrors: [...consoleErrors],
        })
        if (m.overflow > 0)
          runtime.overflow.push({
            page: entry.path,
            viewport: viewport.label,
            theme,
            overflow: m.overflow,
          })
        if (m.smallFonts.length || m.smallTargets.length || m.unnamedControls.length) {
          runtime.offenders.push({ page: entry.path, viewport: viewport.label, theme, ...m })
        }
      }
    }
  }

  fs.writeFileSync(path.join(OUT, 'audit-runtime.json'), JSON.stringify(runtime, null, 2))
  await browser.close()
  console.log(
    `Audit selesai: ${runtime.pages.length} kombinasi halaman, overflow > 0: ${runtime.overflow.length}`
  )
  console.log(`Offender: ${runtime.offenders.length}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
