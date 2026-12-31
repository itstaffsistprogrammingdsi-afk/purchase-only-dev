/*
 * E2E lokal APK Online: pastikan build mode online terpisah dari APK Offline —
 * tanpa tab Sinkron, draft, backup, atau antrean offline; simpan langsung ke
 * server; dan menampilkan gerbang koneksi saat perangkat offline.
 * Jalankan `npm run build:native:online` lebih dulu, lalu:
 *   node tests/e2e/online_mode.cjs
 */
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const DIST = path.resolve(__dirname, '../../dist-native-online')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
}
const results = []
const requests = []
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='

async function startServer() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('dist-native-online belum dibangun. Jalankan npm run build:native:online.')
  }
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname)
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
    const file = path.resolve(DIST, relative)
    if (!file.startsWith(DIST + path.sep) && file !== path.join(DIST, 'index.html')) {
      response.writeHead(403)
      response.end('forbidden')
      return
    }
    fs.readFile(file, (error, data) => {
      if (error) {
        response.writeHead(404)
        response.end('not found')
        return
      }
      response.writeHead(200, {
        'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
      })
      response.end(data)
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return server
}

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}

function bootstrapPayload() {
  const now = new Date().toISOString()
  return {
    user: {
      id: 'owner-1',
      username: 'procurement',
      fullName: 'Tim Purchasing',
      role: 'procurement',
    },
    serverTime: now,
    captureTablesReady: true,
    limits: { suppliers: 200, products: 2000, batches: 200 },
    truncated: { suppliers: false, products: false, batches: false },
    masters: {
      suppliers: [
        {
          id: 'sup-1',
          code: 'SUP-01',
          name: 'Supplier Uji',
          city: 'Semarang',
          currency: 'IDR',
          updatedAt: null,
        },
      ],
      products: [
        {
          id: 'prod-1',
          code: 'LMP-12V',
          name: 'Lampu LED 12V',
          tradeName: null,
          categoryId: null,
          typeId: null,
          unitId: null,
          cbmPerUnit: null,
          lengthCm: null,
          widthCm: null,
          heightCm: null,
          diameterCm: null,
          shape: null,
          imageUrl: '/api/purchasing/capture/photos/photo-1',
          updatedAt: null,
        },
      ],
      variants: [],
      batches: [],
      warehouses: [
        {
          id: 'wh-1',
          code: 'WH-01',
          name: 'Gudang Uji',
          type: 'utama',
          location: null,
          updatedAt: null,
        },
      ],
      divisions: [{ id: 'div-1', code: 'DIV-01', name: 'Divisi Uji', updatedAt: null }],
      categories: [],
      types: [],
      units: [{ id: 'unit-1', name: 'Pcs', updatedAt: null }],
    },
    capture: { visits: [], items: [], photos: [], measurements: [], references: [] },
    counts: { suppliers: 1, products: 1, variants: 0, batches: 0, visits: 0, items: 0, photos: 0 },
  }
}

async function routeApi(page) {
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    requests.push({ method, path: url.pathname })
    if (url.pathname === '/api/mobile/login' && method === 'POST') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          token: 'online-token',
          expiresAt: null,
          user: bootstrapPayload().user,
        }),
      })
    }
    if (url.pathname === '/api/mobile/capture/bootstrap' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(bootstrapPayload()),
      })
    }
    if (url.pathname === '/api/mobile/capture/photos/photo-1' && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(PNG_1X1, 'base64'),
      })
    }
    if (url.pathname.startsWith('/api/mobile/capture/visits/') && method === 'PUT') {
      const body = request.postDataJSON() || {}
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: url.pathname.split('/').pop(), version: body.version ?? 1 }),
      })
    }
    if (url.pathname.startsWith('/api/mobile/capture/items/') && method === 'PUT') {
      const body = request.postDataJSON() || {}
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: url.pathname.split('/').pop(), version: body.version ?? 1 }),
      })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    })
  })
}

async function main() {
  const server = await startServer()
  const base = `http://127.0.0.1:${server.address().port}/`
  const browser = await chromium.launch({
    executablePath: process.env.FIELD_E2E_CHROME || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await routeApi(page)
  await page.goto(base, { waitUntil: 'networkidle' })
  await page.waitForSelector('.field-app')

  const login = await page.evaluate(() => ({
    title: document.title,
    mode: document.documentElement.dataset.appMode,
    headerChip: Boolean(document.querySelector('.field-header .field-mode-chip')),
    headerNetwork: Boolean(document.querySelector('.field-header .field-network')),
    themeToggle: Boolean(document.querySelector('.field-header .field-theme-toggle')),
    intro: document.querySelector('.field-note')?.textContent ?? '',
    brand: document.querySelector('.field-brand h1')?.textContent ?? '',
  }))
  check(
    'Login APK Online memakai header ringkas Penpot dengan toggle tema',
    login.title === 'DSI Purchase Online' &&
      login.mode === 'online' &&
      login.headerChip === false &&
      login.headerNetwork === false &&
      login.themeToggle === true &&
      login.brand === 'DSI Purchase' &&
      login.intro.includes('APK Online langsung terhubung ke server') &&
      !login.intro.toLowerCase().includes('cadangan lokal'),
    JSON.stringify(login)
  )

  await page.getByLabel('Nama pengguna').fill('procurement')
  await page.getByLabel('Kata sandi').fill('rahasia')
  await page.getByRole('button', { name: 'Masuk' }).click()
  await page.waitForFunction(
    () => document.querySelector('.field-hero__eyebrow')?.textContent?.includes('APK Online'),
    null,
    { timeout: 8000 }
  )
  const home = await page.evaluate(() => ({
    eyebrow: document.querySelector('.field-hero__eyebrow')?.textContent?.trim() ?? '',
    hero: document.querySelector('.field-hero p')?.textContent ?? '',
    tabs: [...document.querySelectorAll('.field-bottom-nav__tab')].map((tab) =>
      tab.textContent?.trim().replace(/\s+/g, ' ')
    ),
    tabCount: document.querySelectorAll('.field-bottom-nav__tab').length,
    draftCard: Boolean(document.querySelector('.field-new-draft')),
    draftBarVisible: Boolean(document.querySelector('.field-draft-bar')),
    howto: document.querySelector('.field-howto')?.innerText ?? '',
    modeCard: Boolean(document.querySelector('.field-mode-card')),
  }))
  check(
    'Beranda APK Online langsung ke server dan tanpa tab Sinkron',
    home.eyebrow === 'APK Online · langsung ke server' &&
      home.hero.includes('dikirim langsung ke server') &&
      home.tabCount === 3 &&
      home.tabs[0].includes('Beranda') &&
      home.tabs[1].includes('Buat') &&
      home.tabs[2].includes('Perangkat') &&
      !home.tabs.some((label) => label.includes('Sinkron')) &&
      !home.draftCard &&
      home.howto.includes('Simpan langsung ke server') &&
      !home.howto.toLowerCase().includes('cadangan lokal'),
    JSON.stringify(home)
  )

  await page.locator('.field-bottom-nav__tab', { hasText: 'Perangkat' }).click()
  await page.waitForSelector('#readiness-title')
  const device = await page.evaluate(() => {
    const text = document.querySelector('.field-main')?.innerText ?? ''
    return {
      heading: document.querySelector('.field-tab-head h2')?.textContent ?? '',
      modeTitle: document.querySelector('.field-mode-card h3')?.textContent ?? '',
      modeDesc: document.querySelector('.field-mode-card p')?.textContent ?? '',
      hasBackup: text.includes('Cadangkan & pulihkan data') || text.includes('Backup lokal'),
      hasStorage: text.includes('Ruang penyimpanan'),
      hasMasterButton: [...document.querySelectorAll('button')].some((button) =>
        button.textContent?.includes('Perbarui data master')
      ),
      text: text.slice(0, 500),
    }
  })
  check(
    'Perangkat APK Online tanpa backup/pulihkan dan tanpa penyimpanan offline',
    device.heading === 'Data master & sesi' &&
      device.modeTitle === 'Online · langsung ke server' &&
      device.modeDesc.includes('Tidak ada antrean, draft, atau backup offline') &&
      !device.hasBackup &&
      !device.hasStorage &&
      device.hasMasterButton,
    JSON.stringify(device)
  )

  await page.locator('.field-bottom-nav__tab', { hasText: 'Beranda' }).click()
  await page.locator('.field-bottom-nav__tab--create').click()
  await page.waitForSelector('.field-screen')
  const formDraftBar = await page.locator('.field-draft-bar').count()
  check('Form APK Online tidak memakai draft lokal', formDraftBar === 0, `draftBar=${formDraftBar}`)
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Pembelian Online APK')
  await page.getByRole('combobox', { name: 'Cari supplier' }).click()
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Supplier Uji' })
    .first()
    .click()
  const requestsBeforeSave = requests.length
  await page.getByRole('button', { name: 'Simpan & lanjut ke barang' }).click()
  await page.waitForFunction(() => location.hash.includes('/item/'), null, { timeout: 8000 })
  await page.waitForSelector('.field-screen')
  await page.getByRole('combobox', { name: 'Cari produk' }).click()
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Lampu LED 12V' })
    .first()
    .waitFor({ timeout: 5000 })
  await page.waitForFunction(
    () => {
      const image = document.querySelector('.field-select__menu img.field-select__thumb')
      return Boolean(image && image.complete && image.naturalWidth > 0)
    },
    null,
    { timeout: 5000 }
  )
  const productPhotoLoaded = await page.evaluate(() => {
    const image = document.querySelector('.field-select__menu img.field-select__thumb')
    return {
      naturalWidth: image?.naturalWidth ?? 0,
      alt: image?.getAttribute('alt') ?? '',
    }
  })
  check(
    'Foto produk dari capture termuat di pemilih produk APK Online',
    productPhotoLoaded.naturalWidth > 0 &&
      productPhotoLoaded.alt.includes('Lampu LED 12V') &&
      requests.some(
        (request) =>
          request.method === 'GET' && request.path === '/api/mobile/capture/photos/photo-1'
      ),
    JSON.stringify(productPhotoLoaded)
  )
  await page.keyboard.press('Escape')
  await page.locator('.field-select__menu').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Produk baru' }).click()
  await page.locator('input[placeholder="Contoh: Lampu LED 12V"]').fill('Produk Online APK')
  await page
    .locator('.field-form__field', { hasText: 'Harga satuan' })
    .locator('input')
    .fill('12000')
  await page.getByRole('button', { name: 'Selesai', exact: true }).click()
  await page.waitForFunction(
    () => /^#\/visit\//.test(location.hash) && !location.hash.includes('/item/'),
    null,
    { timeout: 8000 }
  )
  const saved = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const read = (store) =>
      new Promise((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result)
      })
    const [visits, items] = await Promise.all([read('visits'), read('items')])
    db.close()
    return {
      visit: visits.find((row) => row.name === 'Pembelian Online APK'),
      item: items.find((row) => row.name === 'Produk Online APK'),
    }
  })
  const savedVisitHash = saved.visit?.id ? `#/visit/${saved.visit.id}` : null
  const savedItemHash =
    saved.visit?.id && saved.item?.id
      ? `#/visit/${saved.visit.id}/item/${saved.item.id}/photos`
      : null
  const savedRequests = requests.slice(requestsBeforeSave)
  check(
    'APK Online mengirim pembelian dan barang langsung ke server',
    Boolean(
      saved.visit &&
      saved.visit.syncState === 'synced' &&
      saved.visit.dirty === false &&
      saved.item &&
      saved.item.syncState === 'synced' &&
      saved.item.dirty === false &&
      savedRequests.some(
        (request) => request.method === 'PUT' && /\/capture\/visits\//.test(request.path)
      ) &&
      savedRequests.some(
        (request) => request.method === 'PUT' && /\/capture\/items\//.test(request.path)
      )
    ),
    JSON.stringify({
      visit: [saved.visit?.syncState, saved.visit?.dirty],
      item: [saved.item?.syncState, saved.item?.dirty],
      requests: savedRequests.map((request) => `${request.method} ${request.path}`),
    })
  )

  await context.setOffline(true)
  await page.waitForSelector('.field-connection-gate', { timeout: 8000 })
  const gate = await page.evaluate(() => ({
    text: document.querySelector('.field-connection-gate')?.innerText ?? '',
    stillMounted: Boolean(document.querySelector('.field-app')),
  }))
  check(
    'APK Online diblokir dengan gerbang koneksi saat perangkat offline',
    gate.text.includes('Butuh koneksi internet') &&
      gate.text.includes('tidak menyimpan antrean offline') &&
      gate.stillMounted,
    JSON.stringify(gate)
  )
  await context.setOffline(false)
  await page.waitForFunction(() => !document.querySelector('.field-connection-gate'), null, {
    timeout: 8000,
  })
  check('Gerbang koneksi hilang setelah online kembali', true)

  const darkContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    colorScheme: 'dark',
  })
  const darkPage = await darkContext.newPage()
  await routeApi(darkPage)
  await darkPage.goto(base, { waitUntil: 'networkidle' })
  await darkPage.waitForSelector('.field-app')
  const apkTheme = await darkPage.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: localStorage.getItem('dsi-purchase-theme'),
    toggleLabel: document.querySelector('.field-theme-toggle')?.getAttribute('aria-label') ?? '',
  }))
  check(
    'APK memakai tema terang sebagai default meskipun perangkat mode gelap',
    apkTheme.theme === 'light' &&
      apkTheme.stored === null &&
      apkTheme.toggleLabel === 'Aktifkan tema gelap',
    JSON.stringify(apkTheme)
  )
  await darkContext.close()

  const responsiveViewports = [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [844, 390],
    [1024, 768],
  ]
  const responsiveFailures = []
  const responsiveHashes = ['#/', '#/device', '#/new', savedVisitHash, savedItemHash].filter(
    Boolean
  )
  for (const [width, height] of responsiveViewports) {
    await page.setViewportSize({ width, height })
    for (const hash of responsiveHashes) {
      await page.evaluate((target) => {
        window.location.hash = target
      }, hash)
      await page.waitForTimeout(500)
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
      if (overflow > 1) responsiveFailures.push(`${width}x${height}${hash}:${overflow}`)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  check(
    'APK Online responsif tanpa overflow horizontal di semua ukuran',
    responsiveFailures.length === 0,
    responsiveFailures.join(', ')
  )

  const realErrors = errors.filter(
    (message) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError/i.test(message)
  )
  check(
    'Tidak ada error console/runtime',
    realErrors.length === 0,
    realErrors.slice(0, 3).join(' | ')
  )
  await browser.close()
  server.close()
  const failed = results.filter((row) => !row.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks lulus`)
  if (failed.length) process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
