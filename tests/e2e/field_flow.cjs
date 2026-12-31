/*
 * E2E lokal alur pembelian lapangan cepat, antrean "Perlu dilengkapi",
 * deteksi kartu offline, fallback kamera, dan matriks viewport terhadap build
 * native offline. Jalankan `npm run build:native` lebih dulu, lalu:
 *   node tests/e2e/field_flow.cjs
 * Skrip menyajikan dist-native secara lokal dan hanya memakai IndexedDB
 * browser uji; tidak menghubungi server atau mengubah data nyata.
 */
const { chromium } = require('playwright')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const DIST = path.resolve(__dirname, '../../dist-native')
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
}
let BASE = ''
const results = []

async function startServer() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    throw new Error('dist-native belum dibangun. Jalankan npm run build:native terlebih dahulu.')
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

async function chooseSearchOption(page, label, optionText) {
  await page.getByRole('combobox', { name: label }).click()
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: optionText })
    .first()
    .click()
  await page.waitForTimeout(150)
}

async function openVariantSection(page) {
  const details = page.locator('details.field-variant-section')
  if (!(await details.count())) return false
  if (!(await details.first().evaluate((el) => el.open))) {
    await details.first().locator('summary').click()
    await page.waitForTimeout(180)
  }
  return true
}

async function pointer(page, type, nx, ny) {
  await page.evaluate(
    ({ type, nx, ny }) => {
      const viewport = document.querySelector('.measure-viewport')
      if (!viewport) return
      const rect = viewport.getBoundingClientRect()
      const clientX = rect.left + nx * viewport.scrollWidth - viewport.scrollLeft
      const clientY = rect.top + ny * viewport.scrollHeight - viewport.scrollTop
      viewport.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX,
          clientY,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
        })
      )
    },
    { type, nx, ny }
  )
}

async function dragLine(page, from, to) {
  await page.locator('.measure-viewport').scrollIntoViewIfNeeded()
  await pointer(page, 'pointerdown', from.x, from.y)
  await page.waitForTimeout(70)
  await pointer(page, 'pointermove', to.x, to.y)
  await page.waitForTimeout(70)
  await pointer(page, 'pointerup', to.x, to.y)
  await page.waitForTimeout(180)
}

async function seed(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const now = Date.now()
    const ownerId = 'owner-1'
    const visitBase = {
      ownerId,
      supplierId: null,
      supplierName: 'Supplier Uji',
      supplierCity: null,
      supplierAddress: null,
      supplierPhone: null,
      purchaseBatchId: null,
      batchNumber: 'B-1',
      purchaseType: 'local',
      countries: [],
      departureDate: null,
      targetCbm: null,
      supplierInvoiceNumber: 'INV-1',
      invoiceDate: '2026-12-16',
      dueDate: null,
      currency: 'IDR',
      exchangeRate: 1,
      warehouseId: 'wh-1',
      warehouseName: 'Gudang Uji',
      divisionId: 'div-1',
      divisionName: 'Divisi Uji',
      notes: null,
      status: 'draft',
      version: 1,
      dirty: true,
      syncState: 'pending',
      updatedAt: now,
    }
    const visits = [
      { ...visitBase, id: 'visit-1', name: 'Kunjungan Uji' },
      { ...visitBase, id: 'visit-ready', name: 'Kunjungan Siap' },
      {
        ...visitBase,
        id: 'visit-incomplete',
        name: '',
        supplierName: '',
        warehouseId: null,
        warehouseName: null,
        divisionId: null,
        divisionName: null,
      },
    ]
    const makeItem = (overrides) => ({
      id: crypto.randomUUID(),
      ownerId,
      visitId: 'visit-1',
      name: '',
      code: null,
      productId: null,
      productRef: crypto.randomUUID(),
      categoryId: null,
      typeId: null,
      typeName: null,
      unit: null,
      tradeName: null,
      description: null,
      qty: 1,
      pricePerUnit: 0,
      currency: 'IDR',
      notes: null,
      lengthMm: null,
      widthMm: null,
      heightMm: null,
      diameterMm: null,
      targetWarehouseId: 'wh-1',
      targetDivisionId: 'div-1',
      version: 1,
      dirty: true,
      syncState: 'pending',
      updatedAt: now,
      ...overrides,
    })
    const items = [
      makeItem({ id: 'item-fast', name: '' }),
      makeItem({ id: 'item-incomplete', name: 'Barang kurang' }),
      makeItem({ id: 'item-measure', name: 'Barang ukur' }),
      makeItem({
        id: 'item-ready',
        name: 'Barang siap',
        visitId: 'visit-ready',
        lengthMm: 200,
        widthMm: 100,
        heightMm: 120,
      }),
    ]

    const photoCanvas = document.createElement('canvas')
    photoCanvas.width = 400
    photoCanvas.height = 300
    const pctx = photoCanvas.getContext('2d')
    pctx.fillStyle = '#dddddd'
    pctx.fillRect(0, 0, 400, 300)
    const plainBlob = await new Promise((resolve) => photoCanvas.toBlob(resolve, 'image/png'))

    const measureCanvas = document.createElement('canvas')
    measureCanvas.width = 1000
    measureCanvas.height = 700
    const mctx = measureCanvas.getContext('2d')
    mctx.fillStyle = '#f2f2ee'
    mctx.fillRect(0, 0, 1000, 700)
    mctx.fillStyle = '#111'
    mctx.fillRect(40, 40, 171, 108)
    mctx.fillStyle = '#fff'
    mctx.fillRect(45, 45, 161, 98)
    mctx.fillStyle = '#111'
    mctx.fillRect(320, 220, 400, 100)
    mctx.fillStyle = '#f8c14e'
    mctx.fillRect(330, 230, 380, 80)
    const measureBlob = await new Promise((resolve) => measureCanvas.toBlob(resolve, 'image/png'))
    const sha = async (blob) => {
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
    }
    const makePhoto = async (itemId, side, blob) => ({
      id: crypto.randomUUID(),
      ownerId,
      itemId,
      side,
      targetKind: 'item',
      targetName: null,
      path: '',
      sha256: await sha(blob),
      blob,
      width: blob === plainBlob ? 400 : 1000,
      height: blob === plainBlob ? 300 : 700,
      size: blob.size,
      capturedAt: new Date().toISOString(),
      version: 1,
      dirty: true,
      syncState: 'pending',
      updatedAt: now,
    })
    const photos = [
      await makePhoto('item-fast', 'top', plainBlob),
      await makePhoto('item-ready', 'top', plainBlob),
      await makePhoto('item-ready', 'front', plainBlob),
      await makePhoto('item-measure', 'top', measureBlob),
      await makePhoto('item-measure', 'front', measureBlob),
    ]

    const storeNames = ['meta', 'visits', 'items', 'photos', 'measurements', 'masters']
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite')
      tx.objectStore('meta').put({
        key: 'user',
        value: { id: ownerId, username: 'tester', fullName: 'Tester', role: 'procurement' },
      })
      tx.objectStore('meta').put({
        key: 'bootstrapSummary',
        value: {
          serverTime: new Date(now).toISOString(),
          syncedAt: new Date(now).toISOString(),
          captureTablesReady: true,
          limits: { suppliers: 500, products: 5000, batches: 500 },
          truncated: { suppliers: false, products: false, batches: false },
          counts: {
            suppliers: 1,
            products: 1,
            variants: 0,
            batches: 0,
            visits: 0,
            items: 0,
            photos: 0,
          },
        },
      })
      tx.objectStore('meta').put({ key: 'deviceId', value: 'device-test' })
      tx.objectStore('masters').put({
        id: 'supplier:sup-1',
        kind: 'supplier',
        refId: 'sup-1',
        name: 'Supplier Uji',
        code: 'SUP-1',
        data: { city: 'Semarang', currency: 'IDR' },
        updatedAt: new Date(now).toISOString(),
      })
      tx.objectStore('masters').put({
        id: 'product:prod-1',
        kind: 'product',
        refId: 'prod-1',
        name: 'Produk Master',
        code: 'SKU-1',
        data: {
          tradeName: 'Produk Master',
          categoryId: null,
          typeId: null,
          unitId: null,
          imageUrl:
            'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2240%22 height=%2240%22%3E%3Crect width=%2240%22 height=%2240%22 fill=%22%23e8b54a%22/%3E%3C/svg%3E',
        },
        updatedAt: new Date(now).toISOString(),
      })
      tx.objectStore('masters').put({
        id: 'variant:var-1',
        kind: 'variant',
        refId: 'var-1',
        name: 'Merah',
        code: 'MERAH',
        data: { productId: 'prod-1' },
        updatedAt: new Date(now).toISOString(),
      })
      tx.objectStore('masters').put({
        id: 'warehouse:wh-1',
        kind: 'warehouse',
        refId: 'wh-1',
        name: 'Gudang Uji',
        code: 'WH-1',
        data: { type: 'import' },
        updatedAt: new Date(now).toISOString(),
      })
      tx.objectStore('masters').put({
        id: 'division:div-1',
        kind: 'division',
        refId: 'div-1',
        name: 'Divisi Uji',
        code: 'DIV-1',
        data: {},
        updatedAt: new Date(now).toISOString(),
      })
      for (const visit of visits) tx.objectStore('visits').put(visit)
      for (const item of items) tx.objectStore('items').put(item)
      for (const photo of photos) tx.objectStore('photos').put(photo)
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => reject(tx.error)
    })
    db.close()
    return { itemCount: items.length, photoCount: photos.length }
  })
}

async function idbReadAll(page, store) {
  return page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('purchase-field-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(name)) {
            db.close()
            resolve([])
            return
          }
          const tx = db.transaction(name, 'readonly')
          const all = tx.objectStore(name).getAll()
          all.onsuccess = () => {
            db.close()
            resolve(
              all.result.map((row) => {
                if (row && row.blob instanceof Blob) {
                  return {
                    ...row,
                    blob: { __blob: true, size: row.blob.size, type: row.blob.type },
                  }
                }
                return row
              })
            )
          }
          all.onerror = () => {
            db.close()
            reject(all.error)
          }
        }
      }),
    store
  )
}

async function idbApply(page, operations) {
  return page.evaluate(
    (ops) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('purchase-field-v1')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const names = [...new Set(ops.map((op) => op.store))].filter((name) =>
            db.objectStoreNames.contains(name)
          )
          if (names.length === 0) {
            db.close()
            resolve(true)
            return
          }
          const tx = db.transaction(names, 'readwrite')
          for (const op of ops) {
            if (!db.objectStoreNames.contains(op.store)) continue
            const store = tx.objectStore(op.store)
            if (op.type === 'put') store.put(op.value)
            else if (op.type === 'delete') store.delete(op.key)
            else if (op.type === 'clear') store.clear()
          }
          tx.oncomplete = () => {
            db.close()
            resolve(true)
          }
          tx.onerror = () => {
            db.close()
            reject(tx.error)
          }
          tx.onabort = () => {
            db.close()
            reject(tx.error)
          }
        }
      }),
    operations
  )
}

async function cleanupVisit(page, visitId) {
  const [items, photos, measurements, drafts] = await Promise.all([
    idbReadAll(page, 'items'),
    idbReadAll(page, 'photos'),
    idbReadAll(page, 'measurements'),
    idbReadAll(page, 'formDrafts'),
  ])
  const visitItems = items.filter((item) => item.visitId === visitId)
  const itemIds = new Set(visitItems.map((item) => item.id))
  const operations = [
    { type: 'delete', store: 'visits', key: visitId },
    { type: 'delete', store: 'syncJobs', key: visitId },
    ...visitItems.map((item) => ({ type: 'delete', store: 'items', key: item.id })),
    ...photos
      .filter((photo) => itemIds.has(photo.itemId))
      .map((photo) => ({ type: 'delete', store: 'photos', key: photo.id })),
    ...measurements
      .filter((measurement) => itemIds.has(measurement.itemId))
      .map((measurement) => ({ type: 'delete', store: 'measurements', key: measurement.id })),
    ...drafts
      .filter((draft) => draft.visitId === visitId)
      .map((draft) => ({ type: 'delete', store: 'formDrafts', key: draft.id })),
  ]
  await idbApply(page, operations)
}

async function waitUntil(predicate, timeoutMs = 8000, intervalMs = 100) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (await predicate()) return true
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
  throw new Error(`waitUntil timeout setelah ${timeoutMs}ms`)
}

async function readSyncTestState(page, visitId, itemId) {
  return page.evaluate(
    async ({ visitId: targetVisitId, itemId: targetItemId }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('purchase-field-v1')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        const read = (storeName) =>
          new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, 'readonly')
            const request = tx.objectStore(storeName).getAll()
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
          })
        const [jobs, visits, items] = await Promise.all([
          read('syncJobs'),
          read('visits'),
          read('items'),
        ])
        return {
          job: jobs.find((row) => row.visitId === targetVisitId) ?? null,
          visit: visits.find((row) => row.id === targetVisitId) ?? null,
          item: targetItemId ? (items.find((row) => row.id === targetItemId) ?? null) : null,
        }
      } finally {
        db.close()
      }
    },
    { visitId, itemId }
  )
}

function testVisit(overrides) {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    ownerId: 'owner-1',
    name: 'Pembelian uji',
    supplierId: null,
    supplierName: 'Supplier Uji',
    supplierCity: null,
    supplierAddress: null,
    supplierPhone: null,
    purchaseBatchId: null,
    batchNumber: 'B-1',
    purchaseType: 'local',
    countries: [],
    departureDate: null,
    targetCbm: null,
    supplierInvoiceNumber: 'INV-UJI',
    invoiceDate: '2026-12-19',
    dueDate: null,
    currency: 'IDR',
    exchangeRate: 1,
    warehouseId: 'wh-1',
    warehouseName: 'Gudang Uji',
    divisionId: 'div-1',
    divisionName: 'Divisi Uji',
    notes: null,
    status: 'draft',
    version: 1,
    dirty: true,
    syncState: 'pending',
    updatedAt: now,
    ...overrides,
  }
}

function testItem(visitId, overrides) {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    ownerId: 'owner-1',
    visitId,
    name: 'Barang uji',
    code: null,
    productId: null,
    productRef: crypto.randomUUID(),
    variantId: null,
    variantName: null,
    variantCode: null,
    variantGroup: null,
    categoryId: null,
    typeId: null,
    typeName: null,
    unit: null,
    tradeName: null,
    description: null,
    qty: 1,
    pricePerUnit: 1000,
    currency: 'IDR',
    notes: null,
    lengthMm: 100,
    widthMm: 100,
    heightMm: 100,
    diameterMm: null,
    targetWarehouseId: 'wh-1',
    targetDivisionId: 'div-1',
    version: 1,
    dirty: true,
    syncState: 'pending',
    updatedAt: now,
    ...overrides,
  }
}

async function main() {
  const server = await startServer()
  BASE = `http://127.0.0.1:${server.address().port}/`
  const browser = await chromium.launch({
    executablePath: process.env.FIELD_E2E_CHROME || process.env.MEASURE_E2E_CHROME || undefined,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (text.includes('purchase-only.103-42-244-197.sslip.io') || text.includes('ERR_FAILED'))
      return
    errors.push(`${text} @ ${message.location().url}`)
  })
  await page.addInitScript(() => {
    localStorage.setItem('purchase-field-api-token', 'test-token')
    const media = navigator.mediaDevices
    if (media?.getUserMedia) {
      const original = media.getUserMedia.bind(media)
      window.__gumCalls = []
      media.getUserMedia = (constraints) => {
        window.__gumCalls.push(constraints ?? {})
        return original(constraints)
      }
    }
  })
  await page.goto(BASE)
  await page.waitForSelector('.field-app', { timeout: 10000 })
  const seeded = await seed(page)
  await page.reload()
  await page.waitForSelector('.field-app')
  check('Seed lokal siap', seeded.itemCount === 4 && seeded.photoCount === 5)
  // Skema utama online diuji lewat route stub; untuk alur lokal awal, mulai dari mode cadangan.
  await context.setOffline(true)

  // Fast flow item baru
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-fast'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const sectionOrder = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.field-screen > .field-form__section, .field-screen > .field-amount-row, .field-screen > details'
      ),
    ]
      .flatMap((node) => {
        if (node.classList.contains('field-amount-row')) {
          return [...node.querySelectorAll('.field-form__section-head h3')].map((h) =>
            h.textContent?.trim()
          )
        }
        const heading = node.querySelector('h3, summary strong')?.textContent?.trim()
        return heading ? [heading] : []
      })
      .filter(Boolean)
  )
  check(
    'Urutan utama produk → foto produk → jumlah → harga → varian → lengkapi nanti',
    sectionOrder[0] === 'Produk' &&
      sectionOrder[1] === 'Foto Produk' &&
      sectionOrder[2] === 'Jumlah' &&
      sectionOrder[3] === 'Harga' &&
      sectionOrder[4] === 'Varian' &&
      sectionOrder[5] === 'Lengkapi nanti',
    sectionOrder.join(' | ')
  )
  const amountLayout = await page.evaluate(() => {
    const row = document.querySelector('.field-amount-row')
    const sections = row ? [...row.querySelectorAll('.field-form__section')] : []
    if (sections.length !== 2) return { count: sections.length }
    const a = sections[0].getBoundingClientRect()
    const b = sections[1].getBoundingClientRect()
    return {
      count: 2,
      a: { x: a.x, y: a.y, width: a.width, height: a.height },
      b: { x: b.x, y: b.y, width: b.width, height: b.height },
    }
  })
  check(
    'Jumlah dan Harga sejajar kiri-kanan',
    amountLayout.count === 2 &&
      Math.abs(amountLayout.a.y - amountLayout.b.y) <= 1 &&
      amountLayout.b.x >= amountLayout.a.x + amountLayout.a.width - 1 &&
      amountLayout.a.width > 100 &&
      amountLayout.b.width > 100,
    JSON.stringify(amountLayout)
  )
  check(
    'Bagian Jumlah dan Harga kompak tidak bertumpuk vertikal',
    amountLayout.count === 2 && amountLayout.a.height < 160 && amountLayout.b.height < 160,
    JSON.stringify(amountLayout)
  )
  const laterOpen = await page.locator('details.field-later').evaluate((el) => el.open)
  check('Bagian Lengkapi nanti tertutup secara default', laterOpen === false)
  const progressText = await page
    .locator('.item-progress')
    .innerText()
    .catch(() => '')
  check(
    'Checklist progres barang fokus ke produk, harga, dan varian (opsional)',
    progressText.includes('Produk') &&
      progressText.includes('Harga') &&
      progressText.includes('Varian (opsional)'),
    progressText.replace(/\n/g, ' | ')
  )
  const autosaveNote = await page
    .locator('.field-autosave-note')
    .innerText()
    .catch(() => '')
  check(
    'Status autosave global menjelaskan perubahan tersimpan otomatis',
    autosaveNote.includes('Tersimpan otomatis.'),
    autosaveNote
  )
  await page.locator('details.field-later summary').first().click()
  await page.waitForTimeout(250)
  await page.waitForTimeout(300)
  const noMeasureUi = await page.evaluate(() => {
    const toggle = document.querySelector('.field-photo-toggle')
    const toggleRect = toggle?.getBoundingClientRect()
    return {
      buttons: [...document.querySelectorAll('button')].some((button) =>
        /ukur dari foto/i.test(button.textContent ?? '')
      ),
      section: Boolean(
        document.querySelector('.item-measure-section, .item-dimension-grid, .measure-screen')
      ),
      tiles: [...document.querySelectorAll('.field-photo-tile__body strong')].map((node) =>
        node.textContent?.trim()
      ),
      requiredBadges: document.querySelectorAll('.field-photo-required').length,
      requirementText:
        document
          .querySelector('.field-photo-requirement-head')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim() ?? '',
      photoToggle: toggle
        ? {
            text: toggle.textContent?.replace(/\s+/g, ' ').trim() ?? '',
            expanded: toggle.getAttribute('aria-expanded'),
            icon: Boolean(toggle.querySelector('svg')),
            height: toggleRect?.height ?? 0,
            width: toggleRect?.width ?? 0,
          }
        : null,
      slaText: document.querySelector('.item-sla')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      slaState: document.querySelector('.item-sla')?.getAttribute('data-sla-state') ?? '',
    }
  })
  check(
    'APK tidak menampilkan menu, tombol, atau bagian pengukuran',
    !noMeasureUi.buttons && !noMeasureUi.section,
    JSON.stringify(noMeasureUi)
  )
  check(
    'Empat format foto utama tampil di atas dan sisanya bisa dibuka',
    JSON.stringify(noMeasureUi.tiles) ===
      JSON.stringify(['Depan', 'Kanan', 'Kiri', 'Dengan penggaris']) &&
      noMeasureUi.requiredBadges === 0 &&
      noMeasureUi.requirementText.includes('opsional') &&
      noMeasureUi.photoToggle?.expanded === 'false' &&
      noMeasureUi.photoToggle.text.includes('Tampilkan 3 foto lainnya') &&
      noMeasureUi.photoToggle.icon &&
      noMeasureUi.photoToggle.height >= 44 &&
      noMeasureUi.photoToggle.width > 200,
    JSON.stringify({
      tiles: noMeasureUi.tiles,
      badges: noMeasureUi.requiredBadges,
      toggle: noMeasureUi.photoToggle,
    })
  )
  const photoToggle = page.locator('.field-photo-toggle')
  await photoToggle.click()
  await page.waitForTimeout(150)
  const expandedPhotos = await page.evaluate(() => ({
    tiles: [...document.querySelectorAll('.field-photo-tile__body strong')].map((node) =>
      node.textContent?.trim()
    ),
    expanded: document.querySelector('.field-photo-toggle')?.getAttribute('aria-expanded'),
    label:
      document.querySelector('.field-photo-toggle')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    icon: Boolean(document.querySelector('.field-photo-toggle svg')),
  }))
  check(
    'Tiga foto lainnya muncul setelah tombol dibuka',
    JSON.stringify(expandedPhotos.tiles) ===
      JSON.stringify(['Depan', 'Kanan', 'Kiri', 'Dengan penggaris', 'Belakang', 'Atas', 'Bawah']) &&
      expandedPhotos.expanded === 'true' &&
      expandedPhotos.label.includes('Sembunyikan foto lainnya') &&
      expandedPhotos.icon,
    JSON.stringify(expandedPhotos)
  )
  check(
    'Target SLA 30–60 detik per SKU ditampilkan',
    noMeasureUi.slaText.includes('Target cepat 30–60 dtk/barang') &&
      ['fast', 'within', 'over'].includes(noMeasureUi.slaState),
    `${noMeasureUi.slaText} · ${noMeasureUi.slaState}`
  )
  const photoTileText = await page
    .locator('.field-photo-tile.has-photo .field-photo-tile__body')
    .first()
    .innerText()
  check(
    'Status foto PWA tidak mengklaim aman di HP',
    photoTileText.includes('Tersimpan di perangkat (PWA)') &&
      !photoTileText.includes('Foto aman di HP'),
    photoTileText.replace(/\n/g, ' ')
  )
  await photoToggle.click()
  await page.waitForTimeout(150)
  const collapsedPhotos = await page.evaluate(() => ({
    tiles: [...document.querySelectorAll('.field-photo-tile__body strong')].map((node) =>
      node.textContent?.trim()
    ),
    expanded: document.querySelector('.field-photo-toggle')?.getAttribute('aria-expanded'),
    label:
      document.querySelector('.field-photo-toggle')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    meta: document.querySelector('.field-photo-toggle__meta')?.textContent?.trim() ?? '',
  }))
  check(
    'Tombol menyembunyikan kembali foto lainnya',
    JSON.stringify(collapsedPhotos.tiles) ===
      JSON.stringify(['Depan', 'Kanan', 'Kiri', 'Dengan penggaris']) &&
      collapsedPhotos.expanded === 'false' &&
      collapsedPhotos.label.includes('Tampilkan 3 foto lainnya') &&
      collapsedPhotos.meta.includes('1 foto'),
    JSON.stringify(collapsedPhotos)
  )
  const compactPhotoLayout = await page.evaluate(() => {
    const wrap = document.querySelector('[data-photo-scope="product"]')
    const grid = wrap?.querySelector('.field-photo-grid')
    const tiles = [...(grid?.children ?? [])].slice(0, 4)
    const rects = tiles.map((tile) => tile.getBoundingClientRect())
    const section = wrap?.closest('.field-form__section')
    return {
      columns: new Set(rects.map((rect) => Math.round(rect.top))).size,
      tileCount: rects.length,
      tileHeight: Math.round(Math.max(...rects.map((rect) => rect.height))),
      sectionHeight: Math.round(section?.getBoundingClientRect().height ?? 0),
    }
  })
  check(
    'Bagian foto produk ringkas: 4 slot dalam satu baris dan tidak memenuhi layar',
    compactPhotoLayout.tileCount === 4 &&
      compactPhotoLayout.columns === 1 &&
      compactPhotoLayout.tileHeight <= 165 &&
      compactPhotoLayout.sectionHeight <= 440,
    JSON.stringify(compactPhotoLayout)
  )

  check(
    'Bagian Varian tersembunyi secara default untuk menghemat ruang',
    await page.evaluate(() => {
      const details = document.querySelector('details.field-variant-section')
      return Boolean(
        details &&
        details.open === false &&
        !document.querySelector('.field-variant-body') &&
        details.querySelector('summary')?.textContent?.includes('Varian')
      )
    })
  )
  await openVariantSection(page)
  const emptyVariantBar = await page.evaluate(() => {
    const section = document.querySelector('.field-variant-section')
    return {
      section: Boolean(section),
      step: section?.querySelector('.field-variant-step strong')?.textContent?.trim() ?? '',
      legacyPanel: Boolean(document.querySelector('.field-add-variant-panel')),
      legacyBar: Boolean(section?.querySelector('.field-variant-bar')),
      contextNote: section?.querySelector('.field-variant-context-note')?.textContent ?? '',
      variantProductPicker: Boolean(section?.querySelector('input[aria-label="Cari produk"]')),
      photoGrid: Boolean(
        section?.querySelector('.field-variant-photos [data-photo-scope="variant"]')
      ),
    }
  })
  check(
    'Bagian Varian hanya punya satu jalur: langkah pilih varian memakai produk di atas',
    emptyVariantBar.section &&
      emptyVariantBar.step === 'Tambah / pilih varian' &&
      emptyVariantBar.contextNote.includes('Pilih produk di bagian Produk di atas dulu.') &&
      emptyVariantBar.variantProductPicker === false &&
      emptyVariantBar.legacyPanel === false &&
      emptyVariantBar.legacyBar === false &&
      emptyVariantBar.photoGrid === false,
    JSON.stringify(emptyVariantBar)
  )

  // Validasi gagal tidak menambah item
  await page.getByRole('button', { name: 'Selesai & tambah barang' }).click()
  await page.waitForSelector('.field-alert-dialog')
  const itemInvalidModal = await page.locator('.field-alert-dialog').innerText()
  const afterInvalid = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('purchase-field-v1')
      r.onsuccess = () => resolve(r.result)
    })
    const count = await new Promise((resolve) => {
      const r = db.transaction('items').objectStore('items').count()
      r.onsuccess = () => resolve(r.result)
    })
    db.close()
    return count
  })
  check(
    'Simpan gagal validasi menampilkan modal dan tidak membuat item kosong',
    itemInvalidModal.includes('Perlu dilengkapi') &&
      itemInvalidModal.includes('Isi nama produk baru') &&
      afterInvalid === seeded.itemCount,
    JSON.stringify({
      modal: itemInvalidModal.replace(/\n/g, ' | ').slice(0, 200),
      count: afterInvalid,
    })
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })
  await page.locator('input[placeholder="Contoh: Lampu LED 12V"]').fill('Produk cepat')
  await page.locator('.field-form__field', { hasText: 'Jumlah barang' }).locator('input').fill('3')
  await page
    .locator('.field-form__field', { hasText: 'Harga satuan' })
    .locator('input')
    .fill('15000')
  await page.getByRole('button', { name: 'Selesai & tambah barang' }).click()
  await page.waitForTimeout(800)
  const afterSave = await page.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open('purchase-field-v1')
      r.onsuccess = () => resolve(r.result)
    })
    const items = await new Promise((resolve) => {
      const r = db.transaction('items').objectStore('items').getAll()
      r.onsuccess = () => resolve(r.result)
    })
    db.close()
    return {
      count: items.length,
      saved: items.find((item) => item.id === 'item-fast'),
      hash: window.location.hash,
    }
  })
  check(
    'Simpan & tambah barang menyimpan sekali lalu membuat satu item baru',
    afterSave.count === seeded.itemCount + 1 &&
      afterSave.saved?.name === 'Produk cepat' &&
      afterSave.saved?.qty === 3 &&
      afterSave.saved?.pricePerUnit === 15000 &&
      afterSave.hash.includes('/item/') &&
      !afterSave.hash.includes('item-fast'),
    `${afterSave.count} item, hash ${afterSave.hash}`
  )
  const noticeText = await page
    .locator('.field-banner--success')
    .innerText()
    .catch(() => '')
  check(
    'Simpan cepat memberi konfirmasi barang tersimpan',
    noticeText.includes('Siap menambah barang berikutnya'),
    noticeText
  )
  const freshItemForm = await page.evaluate(() => {
    const nameInput = document.querySelector('input[placeholder="Contoh: Lampu LED 12V"]')
    const productInput = document.querySelector('input[aria-label="Cari produk"]')
    const qtyInput = [...document.querySelectorAll('.field-form__field')]
      .find((field) => field.textContent?.includes('Jumlah barang'))
      ?.querySelector('input')
    const priceInput = [...document.querySelectorAll('.field-form__field')]
      .find((field) => field.textContent?.includes('Harga satuan'))
      ?.querySelector('input')
    return {
      name: nameInput ? nameInput.value : null,
      product: productInput ? productInput.value : null,
      qty: qtyInput ? qtyInput.value : null,
      price: priceInput ? priceInput.value : null,
    }
  })
  check(
    'Editor barang baru dimulai kosong setelah Simpan & tambah barang',
    (freshItemForm.name === null || freshItemForm.name === '') &&
      (freshItemForm.product === null || freshItemForm.product === '') &&
      freshItemForm.qty === '1' &&
      freshItemForm.price === '',
    JSON.stringify(freshItemForm)
  )

  // Offline interaction
  await context.setOffline(true)
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-incomplete'
  })
  await page.waitForSelector('.field-issue-card', { timeout: 5000 }).catch(() => undefined)
  const offlineText = await page.locator('.field-app').innerText()
  check(
    'Draft tetap bisa dibuka/interaksi saat offline',
    offlineText.toLowerCase().includes('perlu dilengkapi') || offlineText.includes('Kelengkapan'),
    offlineText.slice(0, 500).replace(/\n/g, ' | ')
  )
  // Queue / visit detail
  await page.waitForSelector('.field-issue-card')
  const issueText = await page.locator('.field-issue-card').innerText()
  check(
    'Antrean Perlu dilengkapi menampilkan data pembelian yang kurang',
    issueText.includes('judul pembelian') &&
      issueText.includes('nama supplier') &&
      issueText.includes('tujuan default') &&
      issueText.includes('Ubah pembelian'),
    issueText.slice(0, 200).replace(/\n/g, ' | ')
  )
  const submitDisabled = await page
    .getByRole('button', { name: 'Selesaikan Pembelian' })
    .isDisabled()
  check(
    'Checklist belum siap tetap mengizinkan tombol Selesaikan untuk memberi peringatan',
    !submitDisabled
  )
  await page.getByRole('button', { name: 'Selesaikan Pembelian' }).click()
  await page.waitForSelector('.field-alert-dialog')
  const offlineSubmitModal = await page.locator('.field-alert-dialog').innerText()
  check(
    'Selesaikan saat offline menampilkan modal peringatan yang jelas',
    offlineSubmitModal.includes('Terjadi kesalahan') &&
      offlineSubmitModal.includes('Perangkat sedang offline'),
    offlineSubmitModal.replace(/\n/g, ' | ').slice(0, 160)
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })
  await page.locator('.field-issue-item.is-visit .field-button').first().click()
  await page.waitForTimeout(500)
  const editVisitVisible = await page
    .locator('.field-step-banner', { hasText: 'Langkah 1 dari 3' })
    .isVisible()
    .catch(() => false)
  check(
    'Aksi data pembelian membuka form Ubah pembelian',
    editVisitVisible && page.url().includes('/visit/visit-incomplete/edit')
  )

  // Visit ready
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready'
  })
  await page.waitForTimeout(2500)
  const readyText = await page.locator('.field-app').innerText()
  const readySubmitDisabled = await page
    .getByRole('button', { name: 'Selesaikan Pembelian' })
    .isDisabled()
  const readyIssues = await page
    .locator('.field-issue-card')
    .innerText()
    .catch(() => 'no-issue-card')
  check(
    'Pembelian lengkap (foto + dimensi bentuk) siap dikirim',
    !readySubmitDisabled &&
      (await page.locator('.field-app').innerText()).toLowerCase().includes('data lengkap'),
    `disabled=${readySubmitDisabled} text=${readyText.slice(0, 180).replace(/\n/g, ' | ')} issues=${readyIssues.slice(0, 300).replace(/\n/g, ' | ')}`
  )

  // Varian barang + duplikasi cepat
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const variantControl = await page
    .locator('.field-form__field', { hasText: 'Varian barang' })
    .locator('select')
    .count()
  check(
    'Varian tidak dipilih di awal saat memilih produk',
    variantControl === 0,
    `variantControl=${variantControl}`
  )

  const zoomTrigger = page.getByRole('button', { name: 'Perbesar foto depan' })
  await zoomTrigger.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(150)
  await zoomTrigger.click()
  await page.waitForSelector('.photo-zoom-dialog')
  const photoZoomState = await page.evaluate(() => {
    const dialog = document.querySelector('.photo-zoom-dialog')
    const img = document.querySelector('.photo-zoom-img')
    const rect = img?.getBoundingClientRect()
    return {
      role: dialog?.getAttribute('role') ?? '',
      ariaModal: dialog?.getAttribute('aria-modal') ?? '',
      label: dialog?.getAttribute('aria-label') ?? '',
      caption: document.querySelector('.photo-zoom-dialog .image-zoom-caption')?.textContent ?? '',
      imgSrc: img?.getAttribute('src') ?? '',
      imgWidth: Math.round(rect?.width ?? 0),
      closeButton: Boolean(document.querySelector('.photo-zoom-dialog .image-zoom-close')),
    }
  })
  check(
    'Klik gambar foto membuka modal zoom yang jelas dengan tombol tutup',
    photoZoomState.role === 'dialog' &&
      photoZoomState.ariaModal === 'true' &&
      photoZoomState.label.includes('Depan') &&
      photoZoomState.caption.includes('Foto Produk') &&
      photoZoomState.caption.includes('Depan') &&
      photoZoomState.imgSrc.startsWith('blob:') &&
      photoZoomState.imgWidth > 200 &&
      photoZoomState.closeButton,
    JSON.stringify(photoZoomState)
  )
  await page.keyboard.press('Escape')
  await page.waitForSelector('.photo-zoom-dialog', { state: 'detached' })
  check('Escape menutup modal zoom foto', true)
  await zoomTrigger.click()
  await page.waitForSelector('.photo-zoom-dialog')
  await page.locator('.photo-zoom-backdrop').click({ position: { x: 4, y: 4 } })
  await page.waitForSelector('.photo-zoom-dialog', { state: 'detached' })
  check('Klik area gelap di luar foto menutup modal zoom', true)

  const variantItemCountBefore = await idbReadAll(page, 'items').then((rows) => rows.length)
  await openVariantSection(page)
  const variantPicker = page.getByRole('combobox', { name: 'Pilih varian produk' })
  await variantPicker.click()
  await variantPicker.fill('Merah')
  await page.waitForTimeout(150)
  const createVariantOption = page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Buat varian baru' })
  check(
    'Satu jalur varian: ketik nama baru langsung menawarkan Buat varian baru',
    (await createVariantOption.count()) === 1,
    await createVariantOption.allInnerTexts().then((rows) => rows.join(' | '))
  )
  await createVariantOption.click()
  await page.waitForTimeout(150)
  await page
    .locator('.field-variant-section .field-form__field', { hasText: 'Kode varian' })
    .locator('input')
    .fill('MERAH-1')
  await page.waitForTimeout(800)
  const preSaveVariant = await page.evaluate(() => {
    const next = document.querySelector('.field-variant-next')
    const buttons = [...(next?.querySelectorAll('button') ?? [])]
    const saveButton = buttons.find((node) => node.textContent?.includes('Simpan varian'))
    const nextButton = buttons.find((node) => node.textContent?.includes('Tambah varian lain'))
    return {
      steps: [
        ...document.querySelectorAll(
          '.field-variant-step strong, .field-variant-next__status strong'
        ),
      ].map((node) => node.textContent?.trim()),
      statusText:
        next?.querySelector('.field-variant-next__status small')?.textContent?.trim() ?? '',
      saveText: saveButton?.textContent?.trim() ?? '',
      saveDisabled: Boolean(saveButton?.disabled),
      nextDisabled: Boolean(nextButton?.disabled),
    }
  })
  check(
    'Tombol Simpan varian tampil jelas setelah varian dipilih sebelum bisa tambah varian lain',
    JSON.stringify(preSaveVariant.steps) ===
      JSON.stringify(['Tambah / pilih varian', 'Ambil gambar varian', 'Simpan varian']) &&
      preSaveVariant.statusText === 'Belum disimpan' &&
      preSaveVariant.saveText === 'Simpan varian' &&
      preSaveVariant.saveDisabled === false &&
      preSaveVariant.nextDisabled === true,
    JSON.stringify(preSaveVariant)
  )
  await page.getByRole('button', { name: 'Simpan varian', exact: true }).click()
  await page.waitForSelector('.field-variant-saved-dialog')
  const variantSavedModal = await page.locator('.field-variant-saved-dialog').innerText()
  const variantSavedButtons = await page
    .locator('.field-variant-saved-dialog button')
    .allInnerTexts()
  check(
    'Simpan varian menampilkan modal konfirmasi bahwa varian sudah tersimpan',
    variantSavedModal.includes('Varian tersimpan') &&
      variantSavedModal.includes('Varian Merah (MERAH-1) sudah tercatat') &&
      variantSavedButtons.some((text) => text.includes('Tambah varian lain')) &&
      variantSavedButtons.some((text) => text.includes('Tutup')),
    JSON.stringify({
      modal: variantSavedModal.replace(/\n/g, ' | ').slice(0, 220),
      buttons: variantSavedButtons,
    })
  )
  await page.keyboard.press('Escape')
  await page.waitForSelector('.field-variant-saved-dialog', { state: 'detached' })
  const appliedVariant = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const read = (store) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const [items, photos] = await Promise.all([read('items'), read('photos')])
    db.close()
    return {
      hash: location.hash,
      item: items.find((row) => row.id === 'item-ready'),
      itemCount: items.length,
      photos: photos.filter((row) => row.itemId === 'item-ready').length,
      productTilesWithPhoto: document.querySelectorAll(
        '[data-photo-scope="product"] .field-photo-tile.has-photo'
      ).length,
      variantTilesWithPhoto: document.querySelectorAll(
        '[data-photo-scope="variant"] .field-photo-tile.has-photo'
      ).length,
      productGridCount:
        document.querySelector('[data-photo-scope="product"] .field-count')?.textContent ?? '',
      variantGridCount:
        document.querySelector('[data-photo-scope="variant"] .field-count')?.textContent ?? '',
      legacyPanel: Boolean(document.querySelector('.field-add-variant-panel')),
      legacyBar: Boolean(document.querySelector('.field-variant-bar')),
      title: document.querySelector('.field-screen-head h2')?.textContent ?? '',
      variantValue: document.querySelector('input[aria-label="Pilih varian produk"]')?.value ?? '',
      steps: [
        ...document.querySelectorAll(
          '.field-variant-step strong, .field-variant-next__status strong'
        ),
      ].map((node) => node.textContent?.trim()),
      autosaveText:
        document.querySelector('.field-variant-next__status small')?.textContent?.trim() ?? '',
      saveButton: (() => {
        const button = [...document.querySelectorAll('.field-variant-next button')].find((node) =>
          /Simpan varian|Tersimpan/.test(node.textContent ?? '')
        )
        return {
          text: button?.textContent?.trim() ?? '',
          disabled: Boolean(button?.disabled),
        }
      })(),
      nextButton: (() => {
        const button = [...document.querySelectorAll('.field-variant-next button')].find((node) =>
          node.textContent?.includes('Tambah varian lain')
        )
        return { exists: Boolean(button), disabled: Boolean(button?.disabled) }
      })(),
      notice: document.querySelector('.field-banner--success')?.textContent ?? '',
    }
  })
  check(
    'Pilih varian pada barang tanpa varian memperbarui barang yang sama tanpa membuat item baru',
    appliedVariant.hash.includes('/item/item-ready') &&
      appliedVariant.itemCount === variantItemCountBefore &&
      appliedVariant.item?.variantName === 'Merah' &&
      appliedVariant.item?.variantCode === 'MERAH-1' &&
      appliedVariant.legacyPanel === false &&
      appliedVariant.legacyBar === false &&
      appliedVariant.variantValue.includes('Merah') &&
      appliedVariant.variantValue.includes('MERAH-1'),
    JSON.stringify(appliedVariant)
  )
  check(
    'Simpan varian tercatat: tombol Tersimpan + notifikasi + Tambah varian lain aktif',
    JSON.stringify(appliedVariant.steps) ===
      JSON.stringify(['Tambah / pilih varian', 'Ambil gambar varian', 'Simpan varian']) &&
      appliedVariant.autosaveText === 'Varian tersimpan.' &&
      appliedVariant.saveButton.text === 'Tersimpan' &&
      appliedVariant.saveButton.disabled === true &&
      appliedVariant.nextButton.exists &&
      appliedVariant.nextButton.disabled === false &&
      appliedVariant.notice.includes('Varian Merah (MERAH-1) tersimpan.'),
    JSON.stringify(appliedVariant)
  )
  check(
    'Foto produk yang sudah diambil tetap tersimpan saat memilih varian',
    appliedVariant.photos === 2 &&
      appliedVariant.productTilesWithPhoto >= 1 &&
      appliedVariant.variantTilesWithPhoto === 0 &&
      appliedVariant.productGridCount === '2 foto' &&
      appliedVariant.variantGridCount === '0 foto',
    `photos=${appliedVariant.photos} product=${appliedVariant.productGridCount} variant=${appliedVariant.variantGridCount}`
  )
  check(
    'Judul item menampilkan produk dan varian',
    appliedVariant.title.includes('Barang siap - Merah'),
    appliedVariant.title
  )

  await page.getByRole('button', { name: 'Tambah varian lain', exact: true }).click()
  await page.waitForFunction(
    () => location.hash.includes('/item/') && !location.hash.includes('item-ready'),
    null,
    { timeout: 6000 }
  )
  await page.waitForTimeout(700)
  const variantDuplicateId = await page.evaluate(
    () => location.hash.split('/item/')[1].split('/')[0]
  )
  const duplicateSnapshot = await page.evaluate(async (newId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const read = (store) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const [items, photos] = await Promise.all([read('items'), read('photos')])
    db.close()
    const source = items.find((row) => row.id === 'item-ready')
    const duplicate = items.find((row) => row.id === newId)
    return {
      source,
      duplicate,
      sourcePhotoCount: photos.filter((row) => row.itemId === 'item-ready').length,
      duplicatePhotoCount: photos.filter((row) => row.itemId === newId).length,
      hash: location.hash,
      itemCount: items.length,
      variantOpen: Boolean(document.querySelector('details.field-variant-section')?.open),
      variantGrid: Boolean(document.querySelector('[data-photo-scope="variant"]')),
      steps: [...document.querySelectorAll('.field-variant-step strong')].map((node) =>
        node.textContent?.trim()
      ),
      emptyNote: document.querySelector('.field-variant-empty-note')?.textContent ?? '',
      title: document.querySelector('.field-screen-head h2')?.textContent ?? '',
    }
  }, variantDuplicateId)
  check(
    'Tambah varian lain menyimpan otomatis lalu membuka barang varian baru siap pilih varian berikutnya',
    Boolean(
      duplicateSnapshot.duplicate &&
      variantDuplicateId !== 'item-ready' &&
      duplicateSnapshot.hash.includes('/photos') &&
      duplicateSnapshot.itemCount === variantItemCountBefore + 1 &&
      duplicateSnapshot.variantOpen &&
      duplicateSnapshot.variantGrid === false &&
      JSON.stringify(duplicateSnapshot.steps) === JSON.stringify(['Tambah / pilih varian']) &&
      duplicateSnapshot.emptyNote.includes('Belum ada varian dipilih') &&
      duplicateSnapshot.title.trim() === 'Barang siap' &&
      duplicateSnapshot.duplicate.variantName === null &&
      duplicateSnapshot.duplicate.variantCode === null &&
      duplicateSnapshot.duplicate.name === 'Barang siap' &&
      duplicateSnapshot.duplicate.productId === duplicateSnapshot.source.productId &&
      duplicateSnapshot.duplicate.productRef === duplicateSnapshot.source.productRef &&
      duplicateSnapshot.duplicate.qty === duplicateSnapshot.source.qty &&
      duplicateSnapshot.duplicate.pricePerUnit === duplicateSnapshot.source.pricePerUnit &&
      duplicateSnapshot.duplicate.currency === duplicateSnapshot.source.currency &&
      duplicateSnapshot.duplicate.lengthMm === 200 &&
      duplicateSnapshot.duplicate.widthMm === 100 &&
      duplicateSnapshot.duplicate.heightMm === 120 &&
      duplicateSnapshot.duplicate.targetWarehouseId ===
        duplicateSnapshot.source.targetWarehouseId &&
      duplicateSnapshot.duplicate.targetDivisionId === duplicateSnapshot.source.targetDivisionId
    ),
    JSON.stringify({
      hashId: variantDuplicateId,
      duplicate: duplicateSnapshot.duplicate,
      snapshot: { ...duplicateSnapshot, source: undefined, duplicate: undefined },
    })
  )
  check(
    'Varian saudara baru berstatus draft dirty dan tidak menyalin foto',
    Boolean(
      duplicateSnapshot.duplicate &&
      duplicateSnapshot.duplicate.version === 1 &&
      duplicateSnapshot.duplicate.dirty === true &&
      duplicateSnapshot.duplicate.syncState === 'pending' &&
      duplicateSnapshot.duplicate.syncError === null &&
      duplicateSnapshot.source.variantName === 'Merah' &&
      duplicateSnapshot.source.variantCode === 'MERAH-1' &&
      duplicateSnapshot.sourcePhotoCount === 2 &&
      duplicateSnapshot.duplicatePhotoCount === 0
    ),
    `photos ${duplicateSnapshot.sourcePhotoCount}/${duplicateSnapshot.duplicatePhotoCount}, sync=${duplicateSnapshot.duplicate?.syncState}`
  )

  const newVariantPicker = page.getByRole('combobox', { name: 'Pilih varian produk' })
  await newVariantPicker.click()
  await page.waitForTimeout(150)
  const existingVariantOptions = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Varian yang sudah pernah dibuat muncul sebagai pilihan di barang varian berikutnya',
    existingVariantOptions.some((label) => label.includes('Merah')),
    existingVariantOptions.join(' | ')
  )
  await newVariantPicker.fill('Kuning')
  await page.waitForTimeout(150)
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Buat varian baru' })
    .click()
  await page.waitForTimeout(150)
  await page
    .locator('.field-variant-section .field-form__field', { hasText: 'Kode varian' })
    .locator('input')
    .fill('KUNING-1')
  await page.getByRole('button', { name: 'Simpan varian', exact: true }).click()
  await page.waitForSelector('.field-variant-saved-dialog')
  await page.locator('.field-variant-saved-dialog .field-alert-close').click()
  await page.waitForSelector('.field-variant-saved-dialog', { state: 'detached' })
  await page.waitForTimeout(200)
  const configuredSibling = await page.evaluate(async (newId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const item = await new Promise((resolve, reject) => {
      const request = db.transaction('items').objectStore('items').get(newId)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return {
      variantName: item?.variantName ?? null,
      variantCode: item?.variantCode ?? null,
      title: document.querySelector('.field-screen-head h2')?.textContent ?? '',
      steps: [
        ...document.querySelectorAll(
          '.field-variant-step strong, .field-variant-next__status strong'
        ),
      ].map((node) => node.textContent?.trim()),
      autosaveText:
        document.querySelector('.field-variant-next__status small')?.textContent?.trim() ?? '',
      variantGrid: Boolean(document.querySelector('[data-photo-scope="variant"]')),
      nextButton: (() => {
        const button = [...document.querySelectorAll('.field-variant-next button')].find((node) =>
          node.textContent?.includes('Tambah varian lain')
        )
        return { exists: Boolean(button), disabled: Boolean(button?.disabled) }
      })(),
    }
  }, variantDuplicateId)
  check(
    'Varian berikutnya dipilih, disimpan, lalu siap tambah varian lain',
    configuredSibling.variantName === 'Kuning' &&
      configuredSibling.variantCode === 'KUNING-1' &&
      configuredSibling.title.includes('Barang siap - Kuning') &&
      JSON.stringify(configuredSibling.steps) ===
        JSON.stringify(['Tambah / pilih varian', 'Ambil gambar varian', 'Simpan varian']) &&
      configuredSibling.autosaveText === 'Varian tersimpan.' &&
      configuredSibling.variantGrid &&
      configuredSibling.nextButton.exists &&
      configuredSibling.nextButton.disabled === false,
    JSON.stringify(configuredSibling)
  )

  await context.setOffline(false)
  await page.reload()
  await context.setOffline(true)
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const reloadedVariant = await page.evaluate(async (newId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const item = await new Promise((resolve, reject) => {
      const request = db.transaction('items').objectStore('items').get(newId)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return {
      variantName: item?.variantName ?? null,
      variantCode: item?.variantCode ?? null,
      selected: document.querySelector('.field-form__field select option:checked')?.textContent,
      title: document.querySelector('.field-screen-head h2')?.textContent ?? '',
    }
  }, variantDuplicateId)
  check(
    'Reload tidak menghilangkan varian barang',
    reloadedVariant.variantName === 'Kuning' &&
      reloadedVariant.variantCode === 'KUNING-1' &&
      reloadedVariant.title.includes('Barang siap - Kuning'),
    JSON.stringify(reloadedVariant)
  )

  if (
    !(await page
      .locator('details.field-later summary')
      .first()
      .evaluate((el) => el.parentElement?.open))
  ) {
    await page.locator('details.field-later summary').first().click()
    await page.waitForTimeout(200)
  }
  await page
    .locator('[data-photo-scope="variant"] .field-photo-tile')
    .first()
    .getByRole('button', { name: /Ambil|Ganti|Tambah/ })
    .click()
  await page.waitForSelector('.camera-modal')
  await page
    .getByRole('button', { name: 'Ambil foto' })
    .waitFor({ state: 'visible', timeout: 5000 })
  await page.getByRole('button', { name: 'Ambil foto' }).click()
  await page.waitForTimeout(400)
  const useVariantPhoto = page.getByRole('button', { name: 'Tetap pakai foto ini' })
  if (await useVariantPhoto.isVisible().catch(() => false)) {
    await useVariantPhoto.click()
  }
  await page.waitForSelector('.camera-modal', { state: 'detached', timeout: 5000 })
  await page.waitForFunction(() => !document.querySelector('.field-photo-tile__busy'), null, {
    timeout: 8000,
  })
  const independentPhoto = await page.evaluate(async (newId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const photos = await new Promise((resolve, reject) => {
      const request = db.transaction('photos').objectStore('photos').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return {
      duplicatePhotos: photos.filter((row) => row.itemId === newId).length,
      duplicateIds: photos
        .filter((row) => row.itemId === newId && row.photoScope === 'variant')
        .map((row) => row.id),
      duplicateProductPhotos: photos.filter(
        (row) => row.itemId === newId && (row.photoScope ?? 'product') === 'product'
      ).length,
      sourcePhotos: photos.filter((row) => row.itemId === 'item-ready').length,
      productGridCount:
        document.querySelector('[data-photo-scope="product"] .field-count')?.textContent ?? '',
      variantGridCount:
        document.querySelector('[data-photo-scope="variant"] .field-count')?.textContent ?? '',
    }
  }, variantDuplicateId)
  check(
    'Foto varian baru tersimpan di grid Foto Varian terpisah dari foto produk',
    independentPhoto.duplicatePhotos === 1 &&
      independentPhoto.duplicateIds.length === 1 &&
      independentPhoto.duplicateProductPhotos === 0 &&
      independentPhoto.sourcePhotos === 2 &&
      independentPhoto.productGridCount === '0 foto' &&
      independentPhoto.variantGridCount === '1 foto',
    JSON.stringify(independentPhoto)
  )

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(300)
  await openVariantSection(page)
  const siblingPicker = page.getByRole('combobox', { name: 'Pilih varian produk' })
  await siblingPicker.click()
  await page.waitForTimeout(150)
  const siblingVariantOptions = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Varian yang sudah dibuat muncul sebagai pilihan varian saudara',
    siblingVariantOptions.some((label) => label.includes('Kuning')),
    siblingVariantOptions.join(' | ')
  )
  await page.keyboard.press('Escape')

  // Pencarian, pilih, dan tambah produk
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-measure'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Pilih produk', exact: true }).click()
  const productSearch = page.getByRole('combobox', { name: 'Cari produk' })
  await productSearch.click()
  await productSearch.fill('Produk Master')
  await page.waitForTimeout(150)
  const productOptionTexts = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Pencarian produk menampilkan produk bervarian beserta pilihan variannya',
    productOptionTexts.some((text) => text.includes('Produk Master')) &&
      productOptionTexts.some((text) => text.includes('Merah')),
    productOptionTexts.join(' | ')
  )
  await productSearch.fill('Produk Baru XYZ')
  await page.waitForTimeout(150)
  const createProductText = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Pencarian produk menyediakan aksi tambah produk/SKU baru',
    createProductText.some((text) => text.includes('Tambah produk/SKU baru')),
    createProductText.join(' | ')
  )
  await page.keyboard.press('Escape')
  await productSearch.click()
  await productSearch.fill('Produk Master')
  await page.waitForTimeout(150)
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Produk Master' })
    .first()
    .click()
  await page.waitForTimeout(250)
  const productSectionVariantControls = await page.evaluate(() => {
    const section = [...document.querySelectorAll('.field-form__section')].find(
      (node) => node.querySelector('.field-form__section-head h3')?.textContent?.trim() === 'Produk'
    )
    return {
      variantPicker: Boolean(section?.querySelector('[aria-label="Pilih varian produk"]')),
      variantBar: Boolean(section?.querySelector('.field-variant-bar')),
      variantPanel: Boolean(section?.querySelector('.field-add-variant-panel')),
    }
  })
  check(
    'Menu Produk tidak lagi menampilkan fitur varian',
    !productSectionVariantControls.variantPicker &&
      !productSectionVariantControls.variantBar &&
      !productSectionVariantControls.variantPanel,
    JSON.stringify(productSectionVariantControls)
  )
  await openVariantSection(page)
  const variantFieldLayout = await page.evaluate(() => {
    const fields = [...document.querySelectorAll('.field-variant-fields .field-form__field')]
    const rects = fields.map((field) => field.getBoundingClientRect())
    const codeInput = fields[1]?.querySelector('input')
    return {
      count: fields.length,
      sameRow: rects.length === 2 && Math.abs(rects[0].top - rects[1].top) <= 1,
      codePlaceholder: codeInput?.getAttribute('placeholder') ?? '',
      codeDisabled: Boolean(codeInput?.disabled),
    }
  })
  check(
    'Pemilih varian dan contoh kode varian berada sejajar dalam satu baris',
    variantFieldLayout.count === 2 &&
      variantFieldLayout.sameRow &&
      variantFieldLayout.codePlaceholder === 'Contoh: MERAH-1' &&
      variantFieldLayout.codeDisabled === true,
    JSON.stringify(variantFieldLayout)
  )
  const beforeVariantPick = await page.evaluate(() => ({
    variantGrid: Boolean(
      document.querySelector('.field-variant-photos [data-photo-scope="variant"]')
    ),
    note: document.querySelector('.field-variant-empty-note')?.textContent ?? '',
    steps: [...document.querySelectorAll('.field-variant-step strong')].map((node) =>
      node.textContent?.trim()
    ),
  }))
  check(
    'Grid Foto Varian baru muncul setelah varian dipilih (langkah 1 → 2)',
    beforeVariantPick.variantGrid === false &&
      beforeVariantPick.note.includes('Belum ada varian dipilih') &&
      JSON.stringify(beforeVariantPick.steps) === JSON.stringify(['Tambah / pilih varian']),
    JSON.stringify(beforeVariantPick)
  )
  const variantSummary = await page
    .locator('details.field-variant-section summary')
    .innerText()
    .then((text) => text.replace(/\s+/g, ' ').trim())
  check(
    'Ringkasan Varian tertutup menampilkan produk/varian aktif',
    variantSummary.includes('Varian') && variantSummary.includes('Tanpa varian'),
    variantSummary
  )
  const productVariantPicker = page.getByRole('combobox', { name: 'Pilih varian produk' })
  check(
    'Fitur varian tersedia terpisah di bagian Varian',
    (await productVariantPicker.count()) === 1,
    `variantPickers=${await productVariantPicker.count()}`
  )
  await productVariantPicker.click()
  await productVariantPicker.fill('Merah')
  await page.waitForTimeout(150)
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Merah' })
    .first()
    .click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Simpan varian', exact: true }).click()
  await page.waitForSelector('.field-variant-saved-dialog')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.field-variant-saved-dialog', { state: 'detached' })
  await page.waitForTimeout(200)
  const pickedVariant = await page.evaluate(() => ({
    productValue: document.querySelector('input[aria-label="Cari produk"]')?.value ?? '',
    variantValue: document.querySelector('input[aria-label="Pilih varian produk"]')?.value ?? '',
    variantLabel:
      document
        .querySelector('.field-variant-section .field-form__label')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? '',
    variantSectionHasProductPicker: Boolean(
      document.querySelector(
        '.field-variant-section input[aria-label="Cari produk"], .field-variant-section input[aria-label="Tambah produk"]'
      )
    ),
    nextButton: [...document.querySelectorAll('.field-variant-next button')].some(
      (node) => node.textContent?.includes('Tambah varian lain') && !node.disabled
    ),
    steps: [
      ...document.querySelectorAll(
        '.field-variant-step strong, .field-variant-next__status strong'
      ),
    ].map((node) => node.textContent?.trim()),
    autosaveText:
      document.querySelector('.field-variant-next__status small')?.textContent?.trim() ?? '',
    productGridCount:
      document.querySelector('[data-photo-scope="product"] .field-count')?.textContent ?? '',
    variantGridCount:
      document.querySelector('[data-photo-scope="variant"] .field-count')?.textContent ?? '',
    productTiles: document.querySelectorAll('[data-photo-scope="product"] .field-photo-tile')
      .length,
    variantTiles: document.querySelectorAll('[data-photo-scope="variant"] .field-photo-tile')
      .length,
  }))
  check(
    'Varian memakai produk yang dipilih di atas tanpa memilih produk lagi',
    pickedVariant.productValue.includes('Produk Master') &&
      pickedVariant.variantLabel.includes('Produk Master') &&
      pickedVariant.variantSectionHasProductPicker === false &&
      pickedVariant.variantValue.includes('Merah') &&
      pickedVariant.nextButton,
    JSON.stringify(pickedVariant)
  )
  check(
    'Setelah pilih varian: langkah ambil gambar, Simpan varian, lalu bisa tambah varian lain',
    JSON.stringify(pickedVariant.steps) ===
      JSON.stringify(['Tambah / pilih varian', 'Ambil gambar varian', 'Simpan varian']) &&
      pickedVariant.autosaveText === 'Varian tersimpan.' &&
      pickedVariant.productGridCount === '2 foto' &&
      pickedVariant.variantGridCount === '0 foto' &&
      pickedVariant.productTiles === 4 &&
      pickedVariant.variantTiles === 4,
    JSON.stringify(pickedVariant)
  )
  await productSearch.click()
  await productSearch.fill('Produk Master')
  await page.waitForTimeout(150)
  const listImageCount = await page.locator('.field-select__menu .field-select__thumb').count()
  await page.locator('.field-select__menu .field-select__thumb-btn').first().click()
  await page.waitForSelector('.image-zoom-dialog')
  const zoomState = await page.evaluate(() => ({
    dialog: Boolean(document.querySelector('.image-zoom-dialog')),
    img:
      document.querySelector('.image-zoom-dialog img')?.getAttribute('src') ??
      document.querySelector('.image-zoom-dialog .product-thumb')?.getAttribute('aria-label') ??
      '',
  }))
  check(
    'Gambar produk di list bisa diklik untuk zoom',
    listImageCount > 0 && zoomState.dialog && zoomState.img.length > 0,
    JSON.stringify({ listImageCount, ...zoomState })
  )
  await page.locator('.image-zoom-close').click()
  await page.keyboard.press('Escape')
  const noPhotoSearch = await page.evaluate(() => ({
    button: [...document.querySelectorAll('button')].some((node) =>
      node.textContent?.includes('Cari produk dari foto')
    ),
    results: Boolean(document.querySelector('.item-image-results')),
  }))
  check(
    'Bagian cari produk dari foto sudah dihapus dari form barang',
    !noPhotoSearch.button && !noPhotoSearch.results,
    JSON.stringify(noPhotoSearch)
  )

  // Camera fallback in headless
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-fast'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(500)
  if (
    !(await page
      .locator('details.field-later summary')
      .first()
      .evaluate((el) => el.parentElement?.open))
  ) {
    await page.locator('details.field-later summary').first().click()
    await page.waitForTimeout(200)
  }
  const captureButton = page
    .locator('.field-photo-tile')
    .first()
    .getByRole('button', { name: /Ambil|Ganti|Tambah/ })
  await page.evaluate(() => {
    window.__gumCalls = []
  })
  const cameraOpenStartedAt = Date.now()
  await captureButton.click()
  await page.waitForSelector('.camera-modal')
  await page
    .getByRole('button', { name: 'Ambil foto' })
    .waitFor({ state: 'visible', timeout: 5000 })
  const cameraReadyMs = Date.now() - cameraOpenStartedAt
  const cameraGumCalls = await page.evaluate(() => window.__gumCalls?.length ?? 0)
  check(
    'Kamera dalam aplikasi siap cepat dengan satu permintaan kamera',
    cameraReadyMs < 2500 && cameraGumCalls === 1,
    `readyMs=${cameraReadyMs}, gumCalls=${cameraGumCalls}`
  )
  await page.waitForTimeout(1200)
  const cameraText = await page.locator('.camera-modal').innerText()
  const fallbackButton = await page.getByRole('button', { name: /Kamera sistem/ }).count()
  check(
    'Kamera dalam aplikasi menangani error/izin dan menawarkan kamera sistem',
    fallbackButton > 0 && (cameraText.includes('kamera') || cameraText.includes('Ambil foto')),
    cameraText.slice(0, 180).replace(/\n/g, ' | ')
  )
  const liveCameraCheckCount = await page.locator('.camera-live-check').count()
  check(
    'Kamera foto APK tidak memakai deteksi kartu/pengukuran',
    liveCameraCheckCount === 0 &&
      cameraText.toLowerCase().includes('kamera foto') &&
      cameraText.includes('Foto Depan') &&
      (await page.locator('.camera-card-overlay').count()) === 0,
    `liveCheck=${liveCameraCheckCount} text=${cameraText.slice(0, 80).replace(/\n/g, ' | ')}`
  )
  const guideState = await page.evaluate(() => {
    const preview = document.querySelector('.camera-preview')?.getBoundingClientRect()
    const object = document.querySelector('.camera-guide__object')?.getBoundingClientRect()
    const hint = document.querySelector('.camera-guide__hint')?.getBoundingClientRect()
    if (!preview || !object || !hint) return null
    const inside = (b) =>
      b.left >= preview.left - 1 &&
      b.top >= preview.top - 1 &&
      b.right <= preview.right + 1 &&
      b.bottom <= preview.bottom + 1
    return {
      hasObjectArea: document.querySelectorAll('.camera-guide__object').length === 1,
      hasCardGuide: Boolean(document.querySelector('.camera-guide__card')),
      orientationButtons: document.querySelectorAll('.camera-orientation__button').length,
      cameraGridLines: document.querySelectorAll('.camera-grid line').length,
      guideInStage: Boolean(document.querySelector('.camera-stage .camera-guide')),
      objectInside: inside(object),
      hintInside: inside(hint),
      hintText: document.querySelector('.camera-guide__hint')?.textContent?.trim() ?? '',
    }
  })
  const controlDistance = await page.evaluate(() => {
    const preview = document.querySelector('.camera-preview')?.getBoundingClientRect()
    const shutter = document.querySelector('.camera-shutter')?.getBoundingClientRect()
    const dialog = document.querySelector('.camera-modal')?.getBoundingClientRect()
    if (!preview || !shutter || !dialog) return null
    return {
      previewCoversScreen: preview.width >= dialog.width - 2 && preview.height >= dialog.height - 2,
      shutterInsidePreview: shutter.top >= preview.top - 1 && shutter.bottom <= preview.bottom + 1,
      shutterFromBottom: Math.round(dialog.bottom - shutter.bottom),
    }
  })
  check(
    'Tampilan kamera penuh (seperti kamera bawaan) dengan tombol ambil dekat jempol',
    Boolean(
      controlDistance &&
      controlDistance.previewCoversScreen &&
      controlDistance.shutterInsidePreview &&
      controlDistance.shutterFromBottom <= 230
    ),
    JSON.stringify(controlDistance)
  )
  const framing = await page.evaluate(() => {
    const preview = document.querySelector('.camera-preview')?.getBoundingClientRect()
    const stage = document.querySelector('.camera-stage')?.getBoundingClientRect()
    const video = document.querySelector('.camera-preview__video')
    if (
      !preview ||
      !stage ||
      !(video instanceof HTMLVideoElement) ||
      !(video.videoWidth > 0) ||
      !(video.videoHeight > 0)
    ) {
      return null
    }
    const objectFit = getComputedStyle(video).objectFit
    const stageAspect = stage.width / stage.height
    const videoAspect = video.videoWidth / video.videoHeight
    return {
      noCrop: objectFit === 'contain' && Math.abs(stageAspect - videoAspect) < 0.02,
      objectFit,
      stageAspect: Number(stageAspect.toFixed(3)),
      videoAspect: Number(videoAspect.toFixed(3)),
      stageInsidePreview:
        stage.left >= preview.left - 1 &&
        stage.right <= preview.right + 1 &&
        stage.top >= preview.top - 1 &&
        stage.bottom <= preview.bottom + 1,
      fillsOneAxis:
        Math.abs(stage.width - preview.width) <= 2 || Math.abs(stage.height - preview.height) <= 2,
      stageSize: [Math.round(stage.width), Math.round(stage.height)],
    }
  })
  check(
    'Pratinjau kamera menampilkan seluruh bingkai (tanpa zoom/crop) dan sejajar dengan panduan',
    Boolean(
      framing &&
      framing.noCrop &&
      framing.stageInsidePreview &&
      framing.fillsOneAxis &&
      guideState?.guideInStage
    ),
    JSON.stringify(framing)
  )
  check(
    'Panduan kamera hanya area foto + catatan opsional, tanpa bingkai/orientasi kartu',
    Boolean(
      guideState &&
      guideState.hasObjectArea &&
      guideState.objectInside &&
      guideState.hintInside &&
      guideState.guideInStage &&
      !guideState.hasCardGuide &&
      guideState.orientationButtons === 0 &&
      guideState.cameraGridLines === 4 &&
      guideState.hintText.includes('opsional')
    ),
    JSON.stringify(guideState)
  )
  await page.locator('.camera-modal__close').click()
  await page.waitForTimeout(200)

  // Layout kamera pada berbagai ukuran: HP kecil/besar, tablet, dan landscape
  for (const [width, height] of [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    const captureButton2 = page
      .locator('.field-photo-tile')
      .first()
      .getByRole('button', { name: /Ambil|Ganti|Tambah/ })
    await captureButton2.click()
    await page.waitForSelector('.camera-modal')
    await page.waitForTimeout(500)
    const layout = await page.evaluate(() => {
      const rect = (selector) => {
        const el = document.querySelector(selector)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return {
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        }
      }
      const preview = rect('.camera-preview')
      const stage = rect('.camera-stage')
      const guide = rect('.camera-guide')
      const object = rect('.camera-guide__object')
      const hint = rect('.camera-guide__hint')
      const shutter = rect('.camera-shutter')
      const head = rect('.camera-modal__head')
      const controls = rect('.camera-controls')
      const video = document.querySelector('.camera-preview__video')
      if (!preview || !stage || !guide || !object || !hint || !shutter || !head || !controls) {
        return { ok: false, reason: 'missing' }
      }
      const eps = 1.5
      const inside = (a, b) =>
        a.left >= b.left - eps &&
        a.right <= b.right + eps &&
        a.top >= b.top - eps &&
        a.bottom <= b.bottom + eps
      const overlap = (a, b) =>
        a.left < b.right - eps &&
        a.right > b.left + eps &&
        a.top < b.bottom - eps &&
        a.bottom > b.top + eps
      const vw = video?.videoWidth ?? 0
      const vh = video?.videoHeight ?? 0
      const videoAspect = vw > 0 && vh > 0 ? vw / vh : 0
      const stageMaximized =
        videoAspect > 0 &&
        Math.abs(stage.width / stage.height - videoAspect) < 0.02 &&
        Math.abs(stage.width - Math.min(preview.width, preview.height * videoAspect)) < 2 &&
        Math.abs(
          stage.height - Math.min(preview.width, preview.height * videoAspect) / videoAspect
        ) < 2
      const noCardGuide =
        !document.querySelector('.camera-guide__card') &&
        !document.querySelector('.camera-orientation__button')
      const viewportOk =
        document.documentElement.scrollWidth <= window.innerWidth + 1 &&
        preview.width >= window.innerWidth - 1 &&
        preview.height >= window.innerHeight - 1 &&
        shutter.top >= preview.top - 1 &&
        shutter.bottom <= window.innerHeight + 1 &&
        shutter.height >= 44
      return {
        ok:
          inside(stage, preview) &&
          stageMaximized &&
          inside(guide, stage) &&
          inside(object, guide) &&
          inside(hint, guide) &&
          object.top >= head.bottom - 0.5 &&
          hint.bottom <= controls.top + 0.5 &&
          !overlap(object, hint) &&
          object.height >= 40 &&
          noCardGuide &&
          viewportOk,
        preview,
        stage: [Math.round(stage.width), Math.round(stage.height)],
        objectHeight: Math.round(object.height),
        stageMaximized,
        captionsClear: object.top >= head.bottom - 0.5 && hint.bottom <= controls.top + 0.5,
        viewportOk,
      }
    })
    check(`Layout kamera @${width}x${height}`, layout.ok, JSON.stringify(layout))
    await page.locator('.camera-modal__close').click()
    await page.waitForTimeout(150)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Ambil foto nyata dengan kamera palsu: satu kali encode + simpan lokal.
  const beforeCaptureCount = await page.evaluate(async (itemId) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('purchase-field-v1')
      q.onsuccess = () => r(q.result)
    })
    const rows = await new Promise((r) => {
      const q = db.transaction('photos').objectStore('photos').index('itemId').getAll(itemId)
      q.onsuccess = () => r(q.result)
    })
    db.close()
    return rows.length
  }, 'item-fast')
  await page
    .locator('.field-photo-tile')
    .first()
    .getByRole('button', { name: /Ambil|Ganti|Tambah/ })
    .click()
  await page.waitForSelector('.camera-modal')
  await page
    .getByRole('button', { name: 'Ambil foto' })
    .waitFor({ state: 'visible', timeout: 5000 })
  let captureStarted = Date.now()
  await page.getByRole('button', { name: 'Ambil foto' }).click()
  await page.waitForTimeout(400)
  const useAnyway = page.getByRole('button', { name: 'Tetap pakai foto ini' })
  if (await useAnyway.isVisible().catch(() => false)) {
    captureStarted = Date.now()
    await useAnyway.click()
  }
  await page.waitForSelector('.camera-modal', { state: 'detached', timeout: 5000 })
  await page.waitForFunction(() => !document.querySelector('.field-photo-tile__busy'), null, {
    timeout: 8000,
  })
  const captureElapsedMs = Date.now() - captureStarted
  const afterCaptureCount = await page.evaluate(async (itemId) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('purchase-field-v1')
      q.onsuccess = () => r(q.result)
    })
    const rows = await new Promise((r) => {
      const q = db.transaction('photos').objectStore('photos').index('itemId').getAll(itemId)
      q.onsuccess = () => r(q.result)
    })
    db.close()
    return rows.length
  }, 'item-fast')
  const captureNotice = await page
    .locator('.field-banner--success')
    .innerText()
    .catch(() => '')
  check(
    'Ambil foto menyimpan tepat satu foto dan selesai cepat',
    afterCaptureCount === beforeCaptureCount + 1 &&
      captureNotice.includes('tersimpan') &&
      captureElapsedMs <= 3000,
    `count ${beforeCaptureCount}->${afterCaptureCount}, ${captureElapsedMs}ms`
  )

  // Bagian foto dokumentasi sudah dihapus dari editor
  const docsRemoved = await page.evaluate(() => ({
    section: Boolean(document.querySelector('.field-photo-docs')),
    docsGrid: document.querySelectorAll('.field-photo-doc').length,
    docsButton: [...document.querySelectorAll('button')].some((node) =>
      /dokumentasi/i.test(node.textContent ?? '')
    ),
    docsText: /foto dokumentasi/i.test(document.body.innerText),
    heading: document.querySelector('.field-photo-grid-head h3')?.textContent?.trim() ?? '',
    history: document.querySelector('.field-photo-history summary')?.textContent?.trim() ?? '',
  }))
  check(
    'Bagian foto dokumentasi sudah dihapus dan judul bagian menjadi Foto Produk',
    !docsRemoved.section &&
      docsRemoved.docsGrid === 0 &&
      !docsRemoved.docsButton &&
      !docsRemoved.docsText &&
      docsRemoved.heading === 'Foto Produk',
    JSON.stringify(docsRemoved)
  )

  await page.getByRole('button', { name: 'Selesai', exact: true }).click()
  await page.waitForFunction(() => location.hash === '#/visit/visit-1', null, {
    timeout: 6000,
  })
  await page.waitForTimeout(500)
  const savedWithoutMeasure = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const read = (store) =>
      new Promise((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const [items, photos, measurements] = await Promise.all([
      read('items'),
      read('photos'),
      read('measurements'),
    ])
    db.close()
    const item = items.find((row) => row.id === 'item-fast')
    const card = [...document.querySelectorAll('.field-item-card')].find((node) =>
      node.textContent?.includes('Produk cepat')
    )
    return {
      name: item?.name ?? null,
      photos: photos.filter((row) => row.itemId === 'item-fast').length,
      measurements: measurements.filter((row) => row.itemId === 'item-fast').length,
      cardText: card?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      hasMeasureMenu: Boolean(document.querySelector('.item-measure-section')),
    }
  })
  check(
    'Simpan barang tanpa pengukuran menyimpan foto dan kartu Siap',
    savedWithoutMeasure.name === 'Produk cepat' &&
      savedWithoutMeasure.photos === 2 &&
      savedWithoutMeasure.measurements === 0 &&
      savedWithoutMeasure.cardText.includes('Siap') &&
      savedWithoutMeasure.cardText.includes('2 foto') &&
      !/dokumentasi/i.test(savedWithoutMeasure.cardText) &&
      !savedWithoutMeasure.hasMeasureMenu,
    JSON.stringify(savedWithoutMeasure)
  )

  // Responsive matrix
  const viewports = [
    [320, 640],
    [360, 800],
    [390, 844],
    [430, 932],
    [600, 960],
    [768, 1024],
    [844, 390],
  ]
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    const routes = ['#/', '#/visit/visit-1', '#/visit/visit-1/item/item-fast']
    let overflow = false
    let detail = ''
    for (const hash of routes) {
      await page.evaluate((value) => {
        window.location.hash = value
      }, hash)
      await page.waitForTimeout(250)
      if (hash.includes('/item/')) {
        const details = page.locator('details.field-later')
        if (await details.count()) {
          const open = await details.evaluate((el) => el.open)
          if (!open) await details.locator('summary').first().click()
          await page.waitForTimeout(150)
        }
      }
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }))
      if (metrics.scrollWidth > metrics.innerWidth + 1) {
        overflow = true
        detail = `${hash} ${metrics.scrollWidth}>${metrics.innerWidth}`
        break
      }
    }
    check(`Tanpa overflow horizontal @${width}x${height}`, !overflow, detail)
  }
  await page.setViewportSize({ width: 390, height: 844 })

  // Handler tombol/gestur Back Android
  await page.evaluate(() => {
    window.location.hash = '#/'
  })
  await page.waitForTimeout(350)
  const backAtHome = await page.evaluate(() =>
    typeof window.__purchaseHandleBack === 'function' ? window.__purchaseHandleBack() : null
  )
  check('Handler back Android tersedia dan false di halaman utama', backAtHome === false)

  const bottomNavHome = await page.evaluate(() => {
    const nav = document.querySelector('.field-bottom-nav')
    if (!nav) return null
    const rect = nav.getBoundingClientRect()
    return {
      position: getComputedStyle(nav).position,
      rect: {
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        height: Math.round(rect.height),
      },
      viewportHeight: window.innerHeight,
      tabs: [...nav.querySelectorAll('.field-bottom-nav__tab')].map((link) => ({
        label: link.innerText.trim().replace(/\n+/g, ' '),
        ariaLabel: link.getAttribute('aria-label') ?? '',
        active: link.getAttribute('aria-current') === 'page',
        href: link.getAttribute('href'),
        minHeight: Math.round(link.getBoundingClientRect().height),
      })),
      howtoOpen: document.querySelector('.field-howto')?.hasAttribute('open') ?? null,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      brand: document.querySelector('.field-brand h1')?.textContent ?? '',
      brandEyebrow: Boolean(document.querySelector('.field-brand__eyebrow')),
      documentTitle: document.title,
    }
  })
  check(
    'Header diringkas menjadi brand DSI Purchase',
    bottomNavHome?.brand === 'DSI Purchase' &&
      bottomNavHome.brandEyebrow === false &&
      bottomNavHome.documentTitle === 'DSI Purchase',
    JSON.stringify({
      brand: bottomNavHome?.brand,
      eyebrow: bottomNavHome?.brandEyebrow,
      title: bottomNavHome?.documentTitle,
    })
  )
  check(
    'Bottom nav 4 tab tampil di layar utama dengan Beranda aktif dan Buat sebagai aksi utama',
    Boolean(
      bottomNavHome &&
      bottomNavHome.position === 'fixed' &&
      bottomNavHome.viewportHeight - bottomNavHome.rect.bottom <= 24 &&
      bottomNavHome.viewportHeight - bottomNavHome.rect.bottom >= 4 &&
      bottomNavHome.rect.height >= 56 &&
      bottomNavHome.tabs.length === 4 &&
      bottomNavHome.tabs[0].label.includes('Beranda') &&
      bottomNavHome.tabs[1].label.includes('Buat') &&
      bottomNavHome.tabs[1].ariaLabel.includes('Buat pembelian baru') &&
      bottomNavHome.tabs[2].label.includes('Sinkron') &&
      bottomNavHome.tabs[2].ariaLabel.includes('transaksi belum dikirim') &&
      bottomNavHome.tabs[3].label.includes('Perangkat') &&
      bottomNavHome.tabs.every((tab) => tab.minHeight >= 44) &&
      bottomNavHome.tabs[0].active &&
      bottomNavHome.howtoOpen === false &&
      bottomNavHome.overflow === 0
    ),
    JSON.stringify(bottomNavHome)
  )

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(100)
  await page.locator('.field-bottom-nav__tab', { hasText: 'Sinkron' }).click()
  await page.waitForTimeout(450)
  const syncTab = await page.evaluate(() => ({
    hash: window.location.hash,
    scrollY: Math.round(window.scrollY),
    heading: document.querySelector('.field-tab-head h2')?.textContent ?? '',
    active: document
      .querySelector('.field-bottom-nav__tab.is-active')
      ?.innerText.trim()
      .replace(/\n+/g, ' '),
    hasNav: Boolean(document.querySelector('.field-bottom-nav')),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }))
  check(
    'Tab Sinkron membuka halaman sinkronisasi yang nyata dari posisi atas',
    syncTab.hash === '#/sync' &&
      syncTab.scrollY === 0 &&
      syncTab.heading === 'Data aman & pengiriman' &&
      syncTab.active.includes('Sinkron') &&
      syncTab.hasNav &&
      syncTab.overflow === 0,
    JSON.stringify(syncTab)
  )

  await page.locator('.field-bottom-nav__tab', { hasText: 'Perangkat' }).click()
  await page.waitForTimeout(450)
  const deviceTab = await page.evaluate(() => ({
    hash: window.location.hash,
    scrollY: Math.round(window.scrollY),
    heading: document.querySelector('.field-tab-head h2')?.textContent ?? '',
    active: document
      .querySelector('.field-bottom-nav__tab.is-active')
      ?.innerText.trim()
      .replace(/\n+/g, ' '),
    readiness: Boolean(document.querySelector('#readiness-title')),
    masterButton: [...document.querySelectorAll('button')].some((b) =>
      b.textContent?.includes('Perbarui data master')
    ),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }))
  check(
    'Tab Perangkat membuka kesiapan offline dan aksi data master',
    deviceTab.hash === '#/device' &&
      deviceTab.scrollY === 0 &&
      deviceTab.heading === 'Data master & sesi' &&
      deviceTab.active.includes('Perangkat') &&
      deviceTab.readiness &&
      deviceTab.masterButton &&
      deviceTab.overflow === 0,
    JSON.stringify(deviceTab)
  )

  const tabBack = await page.evaluate(() => window.__purchaseHandleBack?.() ?? null)
  await page.waitForTimeout(350)
  const tabBackHash = await page.evaluate(() => window.location.hash)
  check(
    'Back Android dari tab Sinkron/Perangkat kembali ke Beranda',
    tabBack === true && tabBackHash === '#/',
    `handled=${tabBack} hash=${tabBackHash}`
  )

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(250)
  const navHiddenOnDetail = (await page.locator('.field-bottom-nav').count()) === 0
  const visitBack = await page.evaluate(() => window.__purchaseHandleBack?.() ?? null)
  await page.waitForTimeout(300)
  const visitBackHash = await page.evaluate(() => window.location.hash)
  check(
    'Detail pembelian menyembunyikan bottom nav dan Back kembali ke daftar',
    navHiddenOnDetail && visitBack === true && visitBackHash === '#/',
    `navHidden=${navHiddenOnDetail} handled=${visitBack} hash=${visitBackHash}`
  )

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(300)
  const backButton = await page.evaluate(() => {
    const el = document.querySelector('.field-screen-head .field-icon-button--back')
    if (!el) return null
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    return {
      text: el.innerText.trim(),
      border: style.borderTopWidth,
      background: style.backgroundColor,
      height: Math.round(rect.height),
      eyebrow: Boolean(document.querySelector('.field-screen-head .field-eyebrow')),
    }
  })
  check(
    'Tombol kembali menyatu dengan header dan memiliki label jelas',
    Boolean(
      backButton &&
      backButton.text === 'Kembali' &&
      backButton.border === '0px' &&
      backButton.background === 'rgba(0, 0, 0, 0)' &&
      backButton.height >= 44
    ),
    JSON.stringify(backButton)
  )
  check(
    'Header layar tidak lagi menampilkan label ganda PEMBELIAN OFFLINE',
    backButton?.eyebrow === false,
    JSON.stringify(backButton)
  )
  const itemBeforeBack = (await idbReadAll(page, 'items')).find((row) => row.id === 'item-ready')
  const itemBack = await page.evaluate(() => window.__purchaseHandleBack?.() ?? null)
  await page.waitForTimeout(300)
  const itemBackHash = await page.evaluate(() => window.location.hash)
  const itemAfterBack = (await idbReadAll(page, 'items')).find((row) => row.id === 'item-ready')
  check(
    'Back Android dari editor item kembali ke detail pembelian',
    itemBack === true && itemBackHash === '#/visit/visit-ready',
    `handled=${itemBack} hash=${itemBackHash}`
  )
  check(
    'Kembali tanpa perubahan tidak menandai barang tersimpan ulang',
    Boolean(itemBeforeBack) &&
      itemAfterBack?.version === itemBeforeBack?.version &&
      itemAfterBack?.updatedAt === itemBeforeBack?.updatedAt,
    JSON.stringify({
      before: [itemBeforeBack?.version, itemBeforeBack?.updatedAt],
      after: [itemAfterBack?.version, itemAfterBack?.updatedAt],
    })
  )

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(300)
  await page.locator('.field-screen-head .field-icon-button--back').click()
  await page.waitForTimeout(400)
  const headerBackHash = await page.evaluate(() => window.location.hash)
  check(
    'Tombol kembali di header mengembalikan ke detail pembelian',
    headerBackHash === '#/visit/visit-ready',
    headerBackHash
  )

  // Back Android harus menutup dialog konfirmasi, bukan keluar dari layar
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Hapus barang', exact: true }).click()
  await page.waitForSelector('.field-confirm-dialog')
  const backWhileConfirm = await page.evaluate(() => window.__purchaseHandleBack?.() ?? null)
  await page.waitForSelector('.field-confirm-dialog', { state: 'detached' })
  const confirmBackState = await page.evaluate(() => ({
    hash: window.location.hash,
    dialog: Boolean(document.querySelector('.field-confirm-dialog')),
    itemStillThere: Boolean(document.querySelector('.field-item-card')),
  }))
  check(
    'Back Android menutup dialog konfirmasi tanpa keluar dari layar',
    backWhileConfirm === true &&
      confirmBackState.hash === '#/visit/visit-ready/item/item-ready' &&
      confirmBackState.dialog === false,
    JSON.stringify({ backWhileConfirm, ...confirmBackState })
  )
  await page.locator('.field-screen-head .field-icon-button--back').click()
  await page.waitForTimeout(400)

  // ===== Tahap 1: Autosave dan pemulihan draft =====
  await context.setOffline(true)
  await page.evaluate(() => {
    window.location.hash = '#/new'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(350)
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Draft uji autosave')
  await page.waitForTimeout(850)
  const draftsAfterSave = await idbReadAll(page, 'formDrafts')
  const autoDraft = draftsAfterSave.find((draft) => draft.id === 'new:owner-1')
  const draftStatusText = await page.locator('.field-draft-bar__status').innerText()
  check(
    'Autosave form pembelian menyimpan draft dan status Tersimpan lokal',
    autoDraft?.values?.name === 'Draft uji autosave' && draftStatusText.includes('Tersimpan lokal'),
    JSON.stringify({ name: autoDraft?.values?.name, status: draftStatusText })
  )

  await context.setOffline(false)
  await page.reload()
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(500)
  await context.setOffline(true)
  const restoredDraftName = await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .inputValue()
  const restoredDraftBar = await page.locator('.field-draft-bar__status').innerText()
  check(
    'Draft pembelian pulih setelah reload/force-close',
    restoredDraftName === 'Draft uji autosave' && restoredDraftBar.includes('Tersimpan lokal'),
    JSON.stringify({ name: restoredDraftName, status: restoredDraftBar })
  )

  await idbApply(page, [
    {
      type: 'put',
      store: 'formDrafts',
      value: {
        id: 'new:owner-1',
        ownerId: 'owner-1',
        visitId: 'draft-rusak',
        kind: 'new',
        values: { rusak: true },
        updatedAt: Date.now(),
      },
    },
  ])
  await context.setOffline(false)
  await page.reload()
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(600)
  await context.setOffline(true)
  const corruptDraftName = await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .inputValue()
  const draftsAfterCorrupt = await idbReadAll(page, 'formDrafts')
  const corruptDraftNotices = await page.locator('.field-inline-notice').allInnerTexts()
  check(
    'Draft rusak diabaikan tanpa crash dan dibersihkan',
    corruptDraftName === '' &&
      !draftsAfterCorrupt.some((draft) => draft.id === 'new:owner-1') &&
      corruptDraftNotices.some((text) => text.includes('rusak')),
    JSON.stringify({ name: corruptDraftName, notices: corruptDraftNotices })
  )

  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Draft balik cepat')
  await page.locator('.field-screen-head .field-icon-button--back').click()
  await page.waitForSelector('.field-new-draft')
  const quickBackDraftText = await page.locator('.field-new-draft').innerText()
  check(
    'Draft tersimpan saat kembali cepat sebelum debounce selesai',
    quickBackDraftText.includes('Draft balik cepat'),
    quickBackDraftText.replace(/\n/g, ' | ').slice(0, 180)
  )
  await page.getByRole('button', { name: 'Lanjutkan draft' }).click()
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const continuedDraftName = await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .inputValue()
  check(
    'Tombol Lanjutkan draft memuat kembali isian draft',
    continuedDraftName === 'Draft balik cepat',
    continuedDraftName
  )
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Draft pulih beranda')
  await page.waitForTimeout(850)
  await page.evaluate(() => {
    window.location.hash = '#/'
  })
  await page.waitForFunction(
    () => document.querySelector('.field-new-draft')?.textContent?.includes('Draft pulih beranda'),
    null,
    { timeout: 3000 }
  )
  const homeDraftText = await page.locator('.field-new-draft').innerText()
  check(
    'Beranda menawarkan lanjutkan dan hapus draft pembelian baru',
    homeDraftText.includes('Draft pulih beranda') &&
      homeDraftText.includes('Lanjutkan draft') &&
      homeDraftText.includes('Hapus draft'),
    homeDraftText.replace(/\n/g, ' | ')
  )
  await page.getByRole('button', { name: 'Hapus draft' }).click()
  await page.waitForTimeout(450)
  const draftsAfterDiscard = await idbReadAll(page, 'formDrafts')
  check(
    'Hapus draft membersihkan draft dan kartu beranda',
    (await page.locator('.field-new-draft').count()) === 0 &&
      !draftsAfterDiscard.some((draft) => draft.id === 'new:owner-1')
  )

  await page.evaluate(() => {
    window.location.hash = '#/new'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(350)
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    window.__restoreFormPut = () => {
      IDBObjectStore.prototype.put = original
    }
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'formDrafts') {
        throw new DOMException('Kuota penyimpanan penuh', 'QuotaExceededError')
      }
      return original.apply(this, args)
    }
  })
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Draft penuh')
  await page.waitForTimeout(900)
  const quotaStatus = await page.locator('.field-draft-bar__status').innerText()
  const quotaNotices = await page.locator('.field-inline-notice').allInnerTexts()
  await page.evaluate(() => window.__restoreFormPut?.())
  check(
    'Storage penuh menampilkan kegagalan simpan draft tanpa crash',
    quotaStatus.includes('Gagal menyimpan draft') &&
      quotaNotices.some((text) => text.includes('Gagal menyimpan draft')),
    JSON.stringify({ status: quotaStatus, notices: quotaNotices })
  )
  await page.getByRole('button', { name: 'Buang draft' }).click()
  await page.waitForTimeout(250)

  // Supplier / toko: cari, temukan, dan tambah dari satu kontrol
  const supplierSearch = page.getByRole('combobox', { name: 'Cari supplier' })
  await supplierSearch.click()
  await supplierSearch.fill('Supplier Uji')
  await page.waitForTimeout(150)
  const supplierOptionsText = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Pencarian supplier/toko menemukan data master',
    supplierOptionsText.some((text) => text.includes('Supplier Uji')),
    supplierOptionsText.join(' | ')
  )
  await supplierSearch.fill('Toko Baru Uji')
  await page.waitForTimeout(150)
  const supplierCreateOptions = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Pencarian supplier/toko menyediakan aksi tambah supplier baru',
    supplierCreateOptions.some(
      (text) => text.includes('Tambah supplier/toko baru') && text.includes('Toko Baru Uji')
    ),
    supplierCreateOptions.join(' | ')
  )
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Tambah supplier/toko baru' })
    .click()
  await page.waitForTimeout(200)
  const newSupplierName = await page
    .locator('.field-form__field', { hasText: 'Nama supplier / toko' })
    .locator('input')
    .inputValue()
  check(
    'Aksi tambah supplier mengisi nama supplier/toko baru',
    newSupplierName === 'Toko Baru Uji',
    newSupplierName
  )
  await page.getByRole('button', { name: 'Buang draft' }).click()
  await page.waitForTimeout(250)

  // Negara dipilih lewat nama, bukan kode ISO manual
  await chooseSearchOption(page, 'Tipe pembelian', 'Impor')
  await page.waitForTimeout(150)
  await page.getByRole('combobox', { name: 'Cari negara' }).click()
  const countryOptionLabels = await page
    .locator('.field-select__menu [role="option"]')
    .allInnerTexts()
  check(
    'Pilihan negara memakai nama negara, bukan kode ISO',
    countryOptionLabels.includes('China') &&
      countryOptionLabels.includes('Indonesia') &&
      !countryOptionLabels.some((label) => label.startsWith('CN ')),
    countryOptionLabels.slice(0, 5).join(' | ')
  )
  await page.locator('.field-select__menu [role="option"]', { hasText: /^China$/ }).click()
  await page.waitForTimeout(250)
  const countryChips = await page.locator('.field-country-chips').innerText()
  check(
    'Negara terpilih tampil sebagai chip nama dan bisa dihapus',
    countryChips.includes('China') &&
      (await page.getByRole('button', { name: 'Hapus negara China' }).count()) === 1,
    countryChips.replace(/\n/g, ' | ')
  )
  await page.waitForTimeout(650)
  const countryDraft = (await idbReadAll(page, 'formDrafts')).find(
    (draft) => draft.id === 'new:owner-1'
  )
  check(
    'Kode ISO negara tersimpan otomatis di draft',
    countryDraft?.values?.countries === 'CHN',
    JSON.stringify(countryDraft?.values?.countries)
  )
  await page.getByRole('button', { name: 'Hapus negara China' }).click()
  await page.waitForTimeout(150)
  check(
    'Menghapus chip mengosongkan pilihan negara',
    (await page.locator('.field-country-chips').count()) === 0
  )
  await page.getByRole('button', { name: 'Buang draft' }).click()
  await page.waitForTimeout(250)

  const localCurrencyState = await page.evaluate(() => ({
    hasCurrencyControl: Boolean(
      document.querySelector('.field-select__input[aria-label="Mata uang"]')
    ),
    hasRateInput: [...document.querySelectorAll('.field-form__field')].some(
      (field) => field.textContent?.includes('Kurs') && Boolean(field.querySelector('input'))
    ),
    localNotice: document.body.textContent?.includes(
      'Pembelian lokal otomatis memakai Rupiah (IDR) dengan kurs 1.'
    ),
  }))
  check(
    'Pembelian lokal otomatis IDR tanpa input mata uang & kurs',
    !localCurrencyState.hasCurrencyControl &&
      !localCurrencyState.hasRateInput &&
      localCurrencyState.localNotice === true,
    JSON.stringify(localCurrencyState)
  )
  await chooseSearchOption(page, 'Tipe pembelian', 'Impor')
  await page.waitForTimeout(150)
  const currencyVisibility = await page.evaluate(() => {
    const currencyInput = document.querySelector('.field-select__input[aria-label="Mata uang"]')
    const rateField = [...document.querySelectorAll('.field-form__field')].find((field) =>
      field.textContent?.includes('Kurs')
    )
    const rateInput = rateField?.querySelector('input')
    return {
      currencyValue: currencyInput?.value ?? '',
      rateValue: rateInput ? rateInput.value : null,
    }
  })
  check(
    'Pembelian impor menampilkan mata uang dan kurs dengan awal IDR 1',
    currencyVisibility.currencyValue === 'IDR' && currencyVisibility.rateValue === '1',
    JSON.stringify(currencyVisibility)
  )
  await chooseSearchOption(page, 'Mata uang', 'USD')
  await page.waitForTimeout(200)
  const rateAfterUsd = await page
    .locator('.field-form__field', { hasText: 'Kurs' })
    .locator('input')
    .inputValue()
  await chooseSearchOption(page, 'Mata uang', 'IDR')
  await page.waitForTimeout(150)
  const rateAfterIdr = await page
    .locator('.field-form__field', { hasText: 'Kurs' })
    .locator('input')
    .inputValue()
  check(
    'Ganti mata uang mengosongkan kurs non-IDR dan mengisi kurs IDR 1',
    rateAfterUsd === '' && rateAfterIdr === '1',
    JSON.stringify({ rateAfterUsd, rateAfterIdr })
  )
  await page.getByRole('button', { name: 'Buang draft' }).click()
  await page.waitForTimeout(250)

  // ===== Tahap 2: Validasi per field dan peringatan duplikat =====
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-fast'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const itemCountBeforeInvalid = (await idbReadAll(page, 'items')).length
  await page.locator('.field-form__field', { hasText: 'Jumlah barang' }).locator('input').fill('0')
  await page
    .locator('.field-form__field', { hasText: 'Harga satuan' })
    .locator('input')
    .fill('1000')
  await page.getByRole('button', { name: 'Selesai & tambah barang' }).click()
  await page.waitForSelector('.field-alert-dialog')
  const qtyValidationModal = await page.locator('.field-alert-dialog').innerText()
  const qtyFieldError = await page
    .locator('.field-form__field', { hasText: 'Jumlah barang' })
    .locator('.field-form__error')
    .innerText()
    .catch(() => '')
  const itemCountAfterInvalid = (await idbReadAll(page, 'items')).length
  check(
    'Validasi qty menampilkan modal dan pesan spesifik per field',
    qtyValidationModal.includes('Perlu dilengkapi') &&
      qtyValidationModal.includes('Qty harus bilangan bulat minimal 1.') &&
      qtyFieldError.includes('Qty harus bilangan bulat minimal 1.') &&
      itemCountAfterInvalid === itemCountBeforeInvalid,
    JSON.stringify({
      modal: qtyValidationModal.replace(/\n/g, ' | ').slice(0, 180),
      error: qtyFieldError,
      count: itemCountAfterInvalid,
    })
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/edit'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(350)
  const visitsBeforeDuplicate = (await idbReadAll(page, 'visits')).length
  const visitBeforeDuplicate = (await idbReadAll(page, 'visits')).find(
    (visit) => visit.id === 'visit-1'
  )
  await page.getByRole('button', { name: 'Simpan & lanjut ke barang' }).click()
  await page.waitForSelector('.field-duplicate-panel')
  const duplicateWarningText = await page.locator('.field-duplicate-panel').innerText()
  const visitsDuringDuplicate = (await idbReadAll(page, 'visits')).length
  check(
    'Peringatan pembelian mirip muncul dan bisa dibatalkan',
    duplicateWarningText.includes('Pembelian mirip sudah ada') &&
      duplicateWarningText.includes('Nomor invoice dan supplier sama') &&
      duplicateWarningText.includes('Tetap simpan') &&
      visitsDuringDuplicate === visitsBeforeDuplicate,
    JSON.stringify({ visitsDuringDuplicate, visitsBeforeDuplicate })
  )
  await page.locator('.field-duplicate-cancel').click()
  await page.waitForTimeout(250)
  check(
    'Batal pada peringatan duplikat tidak menyimpan pembelian',
    (await page.locator('.field-duplicate-panel').count()) === 0 &&
      (await idbReadAll(page, 'visits')).length === visitsBeforeDuplicate
  )
  await page.getByRole('button', { name: 'Simpan & lanjut ke barang' }).click()
  await page.waitForSelector('.field-duplicate-panel')
  await page.getByRole('button', { name: 'Tetap simpan' }).click()
  await page.waitForFunction(() => window.location.hash === '#/visit/visit-1')
  await page.waitForTimeout(550)
  const visitsAfterDuplicate = await idbReadAll(page, 'visits')
  const updatedVisit = visitsAfterDuplicate.find((visit) => visit.id === 'visit-1')
  check(
    'Konfirmasi tetap simpan memperbarui pembelian mirip tanpa membuat duplikat baru',
    Boolean(updatedVisit) &&
      visitsAfterDuplicate.length === visitsBeforeDuplicate &&
      updatedVisit.version === (visitBeforeDuplicate?.version ?? 0) + 1,
    `count=${visitsAfterDuplicate.length}`
  )

  // ===== Tahap 5: Pencarian dan filter offline =====
  const failedVisitId = 'visit-gagal'
  const failedItemId = 'item-gagal'
  await cleanupVisit(page, failedVisitId)
  await idbApply(page, [
    {
      type: 'put',
      store: 'visits',
      value: testVisit({
        id: failedVisitId,
        name: 'Pembelian gagal uji',
        supplierName: 'Toko Khusus',
        supplierInvoiceNumber: 'INV-GAGAL-9',
        invoiceDate: '2026-12-19',
        syncState: 'failed',
        syncError: 'Gagal uji',
        updatedAt: Date.now(),
      }),
    },
    {
      type: 'put',
      store: 'items',
      value: testItem(failedVisitId, { id: failedItemId, name: 'Barang khusus' }),
    },
    {
      type: 'put',
      store: 'syncJobs',
      value: {
        visitId: failedVisitId,
        ownerId: 'owner-1',
        status: 'failed',
        attempts: 2,
        nextAttemptAt: null,
        lastError: 'Gagal uji',
        lastFailureKind: 'permanent',
        updatedAt: Date.now(),
      },
    },
  ])
  await page.evaluate(() => {
    window.location.hash = '#/sync'
  })
  await page.waitForTimeout(250)
  await page.evaluate(() => {
    window.location.hash = '#/'
  })
  await page.waitForSelector('.field-search input[type="search"]')
  const searchInput = page.locator('.field-search input[type="search"]')
  await searchInput.fill('barang khusus')
  await page.waitForTimeout(200)
  let searchCardTexts = await page.locator('.field-visit-card').allInnerTexts()
  check(
    'Pencarian offline menemukan barang di dalam pembelian',
    searchCardTexts.length === 1 && searchCardTexts[0].includes('Pembelian gagal uji'),
    JSON.stringify(searchCardTexts)
  )

  await searchInput.fill('')
  await page.locator('.field-chip', { hasText: 'Gagal' }).click()
  await page.waitForTimeout(200)
  searchCardTexts = await page.locator('.field-visit-card').allInnerTexts()
  check(
    'Filter Gagal menampilkan transaksi gagal dengan status jelas',
    searchCardTexts.length === 1 &&
      searchCardTexts[0].includes('Pembelian gagal uji') &&
      searchCardTexts[0].toUpperCase().includes('GAGAL'),
    JSON.stringify(searchCardTexts)
  )
  await page.locator('.field-chip', { hasText: 'Belum terkirim' }).click()
  await page.waitForTimeout(200)
  searchCardTexts = await page.locator('.field-visit-card').allInnerTexts()
  check(
    'Filter Belum terkirim mencakup transaksi pending dan gagal',
    searchCardTexts.some((text) => text.includes('Kunjungan Uji')) &&
      searchCardTexts.some((text) => text.includes('Pembelian gagal uji')),
    `cards=${searchCardTexts.length}`
  )
  await page.locator('.field-chip', { hasText: 'Semua' }).click()
  await page.locator('.field-filter-dates-more > summary').click()
  const dateInputs = page.locator('.field-filter-dates input')
  await dateInputs.nth(0).fill('2026-12-16')
  await dateInputs.nth(1).fill('2026-12-16')
  await page.waitForTimeout(200)
  searchCardTexts = await page.locator('.field-visit-card').allInnerTexts()
  check(
    'Filter tanggal memakai tanggal invoice dan tetap berjalan offline',
    searchCardTexts.some((text) => text.includes('Kunjungan Uji')) &&
      !searchCardTexts.some((text) => text.includes('Pembelian gagal uji')),
    JSON.stringify(searchCardTexts.map((text) => text.split('\n')[0]))
  )
  await dateInputs.nth(0).fill('')
  await dateInputs.nth(1).fill('')
  await searchInput.fill('tidak-ada-hasil-xyz')
  await page.waitForTimeout(200)
  const emptyFilterVisible = await page.locator('.field-empty--filter').isVisible()
  await page.getByRole('button', { name: 'Hapus filter' }).click()
  await page.waitForTimeout(200)
  searchCardTexts = await page.locator('.field-visit-card').allInnerTexts()
  check(
    'Pencarian tanpa hasil menampilkan aksi hapus filter',
    emptyFilterVisible &&
      searchCardTexts.some((text) => text.includes('Kunjungan Uji')) &&
      searchCardTexts.some((text) => text.includes('Pembelian gagal uji'))
  )
  await page.setViewportSize({ width: 360, height: 640 })
  await page.waitForTimeout(200)
  const searchOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  check(
    'Kontrol pencarian dan filter tidak overflow di 360px',
    searchOverflow <= 0,
    `${searchOverflow}`
  )
  await page.setViewportSize({ width: 390, height: 844 })

  // ===== Tahap 6: Backup dan pemulihan =====
  await page.evaluate(() => {
    window.location.hash = '#/device'
  })
  await page.waitForSelector('#backup-title')
  const backupBefore = {
    visits: await idbReadAll(page, 'visits'),
    items: await idbReadAll(page, 'items'),
    photos: await idbReadAll(page, 'photos'),
    measurements: await idbReadAll(page, 'measurements'),
  }
  const [backupDownload] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    page.getByRole('button', { name: 'Ekspor backup' }).click(),
  ])
  const backupPath = await backupDownload.path()
  const backupText = fs.readFileSync(backupPath, 'utf8')
  const backupJson = JSON.parse(backupText)
  check(
    'Ekspor backup menghasilkan JSON berisi data dan foto lokal',
    backupJson.format === 'dsi-purchase-backup' &&
      backupJson.version === 1 &&
      backupDownload.suggestedFilename().startsWith('dsi-purchase-backup-') &&
      backupJson.summary.visits === backupBefore.visits.length &&
      backupJson.summary.items === backupBefore.items.length &&
      backupJson.summary.photos === backupBefore.photos.length &&
      backupJson.data.photos.some(
        (photo) => typeof photo.blobBase64 === 'string' && photo.blobBase64.length > 0
      ) &&
      backupJson.data.photos.some((photo) => photo.photoScope === 'variant'),
    JSON.stringify({
      file: backupDownload.suggestedFilename(),
      visits: backupJson.summary.visits,
      items: backupJson.summary.items,
      photos: backupJson.summary.photos,
    })
  )
  check(
    'Backup tidak memuat token, password, atau kredensial',
    !backupText.includes('test-token') &&
      !backupText.includes('purchase-field-api-token') &&
      !/"password"\s*:/i.test(backupText)
  )

  await page.locator('.field-backup-input').setInputFiles({
    name: 'rusak.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'bukan-backup', version: 1 })),
  })
  await page.waitForSelector('.field-alert-dialog')
  const corruptBackupModal = await page.locator('.field-alert-dialog').innerText()
  const afterCorruptImport = await idbReadAll(page, 'visits')
  check(
    'Import menolak file bukan backup dengan modal tanpa mengubah data',
    corruptBackupModal.includes('bukan backup') &&
      afterCorruptImport.length === backupBefore.visits.length,
    corruptBackupModal.replace(/\n/g, ' | ').slice(0, 200)
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })

  await cleanupVisit(page, 'visit-ready')
  await cleanupVisit(page, 'visit-extra')
  await idbApply(page, [
    {
      type: 'put',
      store: 'visits',
      value: testVisit({ id: 'visit-extra', name: 'Pembelian ekstra' }),
    },
    {
      type: 'put',
      store: 'items',
      value: testItem('visit-extra', { id: 'item-extra', name: 'Barang ekstra' }),
    },
  ])
  const backupBuffer = Buffer.from(backupText)
  await page.locator('.field-backup-input').setInputFiles({
    name: 'backup-uji.json',
    mimeType: 'application/json',
    buffer: backupBuffer,
  })
  await page.waitForSelector('.field-backup-preview')
  const backupPreviewText = await page.locator('.field-backup-preview').innerText()
  const visitsAtPreview = await idbReadAll(page, 'visits')
  check(
    'Preview backup menampilkan ringkasan sebelum menimpa data aktif',
    backupPreviewText.includes('Backup siap dipulihkan') &&
      backupPreviewText.includes('Konfirmasi pulihkan') &&
      backupPreviewText.includes('mengganti seluruh data lokal') &&
      backupPreviewText.includes(String(backupJson.summary.visits)) &&
      visitsAtPreview.some((visit) => visit.id === 'visit-extra') &&
      !visitsAtPreview.some((visit) => visit.id === 'visit-ready'),
    backupPreviewText.replace(/\n/g, ' | ').slice(0, 220)
  )
  await page.locator('.field-backup-preview').getByRole('button', { name: 'Batal' }).click()
  await page.waitForTimeout(250)
  const visitsAfterCancelImport = await idbReadAll(page, 'visits')
  check(
    'Batal memulihkan backup tidak mengubah data aktif',
    (await page.locator('.field-backup-preview').count()) === 0 &&
      visitsAfterCancelImport.some((visit) => visit.id === 'visit-extra')
  )

  await page.locator('.field-backup-input').setInputFiles({
    name: 'backup-uji.json',
    mimeType: 'application/json',
    buffer: backupBuffer,
  })
  await page.waitForSelector('.field-backup-preview')
  await page.getByRole('button', { name: 'Konfirmasi pulihkan' }).click()
  await page.waitForFunction(
    () =>
      document.querySelector('.field-banner--success')?.textContent?.includes('Backup dipulihkan'),
    null,
    { timeout: 15000 }
  )
  await page.waitForTimeout(600)
  const restoredVisits = await idbReadAll(page, 'visits')
  const restoredItems = await idbReadAll(page, 'items')
  const restoredPhotos = await idbReadAll(page, 'photos')
  const restoredMeasurements = await idbReadAll(page, 'measurements')
  check(
    'Konfirmasi memulihkan backup tanpa korupsi data',
    restoredVisits.length === backupBefore.visits.length &&
      restoredItems.length === backupBefore.items.length &&
      restoredPhotos.length === backupBefore.photos.length &&
      restoredMeasurements.length === backupBefore.measurements.length &&
      restoredVisits.some((visit) => visit.id === 'visit-ready') &&
      !restoredVisits.some((visit) => visit.id === 'visit-extra') &&
      restoredPhotos.some((photo) => photo.blob?.__blob === true && photo.blob.size > 0) &&
      restoredPhotos.some((photo) => photo.photoScope === 'variant'),
    JSON.stringify({
      visits: restoredVisits.length,
      items: restoredItems.length,
      photos: restoredPhotos.length,
      measurements: restoredMeasurements.length,
    })
  )

  // ===== Tahap 3: Antrean sinkronisasi, retry, dan idempotency =====
  const syncVisitId = 'visit-sync'
  const syncItemId = 'item-sync'
  const autoVisitId = 'visit-auto'
  const autoItemId = 'item-auto'
  await cleanupVisit(page, syncVisitId)
  await cleanupVisit(page, autoVisitId)
  await idbApply(page, [
    { type: 'put', store: 'visits', value: testVisit({ id: syncVisitId, name: 'Uji sync' }) },
    {
      type: 'put',
      store: 'items',
      value: testItem(syncVisitId, { id: syncItemId, name: 'Barang sync' }),
    },
    {
      type: 'put',
      store: 'syncJobs',
      value: {
        visitId: syncVisitId,
        ownerId: 'owner-1',
        status: 'failed',
        attempts: 1,
        nextAttemptAt: null,
        lastError: 'Gagal sebelumnya',
        lastFailureKind: 'permanent',
        updatedAt: Date.now(),
      },
    },
    { type: 'put', store: 'visits', value: testVisit({ id: autoVisitId, name: 'Uji auto retry' }) },
    {
      type: 'put',
      store: 'items',
      value: testItem(autoVisitId, { id: autoItemId, name: 'Barang auto retry' }),
    },
    {
      type: 'put',
      store: 'syncJobs',
      value: {
        visitId: autoVisitId,
        ownerId: 'owner-1',
        status: 'failed',
        attempts: 1,
        nextAttemptAt: Date.now() + 60000,
        lastError: 'Gagal sementara',
        lastFailureKind: 'transient',
        updatedAt: Date.now(),
      },
    },
  ])

  const syncRequests = []
  let syncMode = 'fail-once'
  let holdReached = null
  let releaseHold = null
  const holdPromise = new Promise((resolve) => {
    holdReached = resolve
  })
  await page.route('**/api/mobile/capture/**', async (route) => {
    const request = route.request()
    const url = request.url()
    const method = request.method()
    let body = null
    try {
      body = request.postDataJSON()
    } catch {
      body = null
    }
    syncRequests.push({ method, url, body })

    if (url.includes('/capture/bootstrap')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: { id: 'owner-1', username: 'tester', fullName: 'Tester', role: 'procurement' },
          serverTime: new Date().toISOString(),
          captureTablesReady: true,
          limits: { suppliers: 0, products: 0, batches: 0 },
          truncated: { suppliers: false, products: false, batches: false },
          masters: {
            suppliers: [],
            products: [],
            batches: [],
            warehouses: [],
            divisions: [],
            categories: [],
            types: [],
            units: [],
            variants: [],
          },
          capture: { visits: [], items: [], photos: [], measurements: [], references: [] },
          counts: {
            suppliers: 0,
            products: 0,
            variants: 0,
            batches: 0,
            visits: 0,
            items: 0,
            photos: 0,
          },
        }),
      })
      return
    }

    if (url.endsWith('/visits/visit-sync') && syncMode === 'fail-once') {
      await route.abort('failed')
      return
    }
    if (url.endsWith('/visits/visit-sync') && syncMode === 'hold') {
      syncMode = 'success'
      holdReached?.()
      await new Promise((resolve) => {
        releaseHold = resolve
      })
    }
    if (url.includes('/photos/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ path: '/photos/uji.jpg', sha256: 'uji' }),
      })
      return
    }
    if (url.endsWith('/submit')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'finalized', message: 'ok' }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: body?.version ?? 1,
        variantId: body?.variantId ?? null,
      }),
    })
  })

  await context.setOffline(false)
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    window.location.hash = '#/sync'
  })
  await page.waitForSelector('.field-sync-queue')
  await page.waitForTimeout(400)
  const pendingQueueRow = page.locator('.field-sync-job', { hasText: 'Kunjungan Uji' }).first()
  const syncQueueRow = page.locator('.field-sync-job', { hasText: 'Uji sync' })
  await syncQueueRow.waitFor()
  check(
    'Antrean per transaksi menampilkan status Belum dikirim dan Gagal',
    (await pendingQueueRow.innerText()).includes('Belum dikirim') &&
      (await syncQueueRow.innerText()).includes('Gagal'),
    JSON.stringify({
      pending: (await pendingQueueRow.innerText()).replace(/\n/g, ' | ').slice(0, 120),
      failed: (await syncQueueRow.innerText()).replace(/\n/g, ' | ').slice(0, 160),
    })
  )

  await syncQueueRow.getByRole('button', { name: 'Coba lagi' }).click()
  await waitUntil(async () => {
    const state = await readSyncTestState(page, syncVisitId, syncItemId)
    return (
      state.job?.status === 'failed' &&
      state.job.lastFailureKind === 'transient' &&
      state.job.attempts >= 2 &&
      typeof state.job.nextAttemptAt === 'number' &&
      state.job.nextAttemptAt > Date.now()
    )
  }, 8000)
  await page.waitForTimeout(300)
  const failedSyncRowText = await syncQueueRow.innerText()
  const visitSyncRequestsAfterFail = syncRequests.filter((request) =>
    request.url.endsWith('/visits/visit-sync')
  )
  await page.waitForSelector('.field-alert-dialog')
  const syncFailureModal = await page.locator('.field-alert-dialog').innerText()
  check(
    'Transaksi gagal sementara menampilkan Gagal, percobaan, jadwal retry, dan modal peringatan',
    failedSyncRowText.includes('Gagal') &&
      failedSyncRowText.includes('Percobaan ke-2') &&
      failedSyncRowText.includes('otomatis dicoba lagi') &&
      visitSyncRequestsAfterFail.length === 1 &&
      syncFailureModal.includes('1 gagal'),
    JSON.stringify({
      row: failedSyncRowText.replace(/\n/g, ' | ').slice(0, 180),
      modal: syncFailureModal.replace(/\n/g, ' | ').slice(0, 160),
    })
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })

  syncMode = 'hold'
  await syncQueueRow.getByRole('button', { name: 'Coba lagi' }).click()
  await holdPromise
  await page.waitForTimeout(150)
  const syncingRowText = await page.locator('.field-sync-job', { hasText: 'Uji sync' }).innerText()
  const syncingJob = (await idbReadAll(page, 'syncJobs')).find((job) => job.visitId === syncVisitId)
  check(
    'Status Mengirim terlihat saat transaksi sedang dikirim',
    syncingRowText.includes('Mengirim') && syncingJob?.status === 'syncing',
    JSON.stringify({ row: syncingRowText.replace(/\n/g, ' | '), db: syncingJob?.status })
  )
  releaseHold?.()
  await waitUntil(async () => {
    const state = await readSyncTestState(page, syncVisitId, syncItemId)
    return (
      state.job?.status === 'sent' &&
      state.job.attempts === 0 &&
      state.visit?.syncState === 'synced' &&
      state.item?.syncState === 'synced'
    )
  }, 8000)
  const visitSyncRequests = syncRequests.filter((request) =>
    request.url.endsWith('/visits/visit-sync')
  )
  const itemSyncRequests = syncRequests.filter((request) =>
    request.url.endsWith('/items/item-sync')
  )
  check(
    'Retry memakai URL, versi, dan payload yang sama (idempoten)',
    visitSyncRequests.length === 2 &&
      visitSyncRequests[0].method === 'PUT' &&
      JSON.stringify(visitSyncRequests[0].body) === JSON.stringify(visitSyncRequests[1].body) &&
      itemSyncRequests.length === 1,
    JSON.stringify({
      visitRequests: visitSyncRequests.length,
      sameBody:
        visitSyncRequests.length === 2 &&
        JSON.stringify(visitSyncRequests[0].body) === JSON.stringify(visitSyncRequests[1].body),
      itemRequests: itemSyncRequests.length,
      urls: syncRequests.map(
        (request) => request.url.split('/api/mobile/capture/')[1] ?? request.url
      ),
    })
  )
  await page.evaluate(() => {
    window.location.hash = '#/'
  })
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.field-visit-card')].some(
      (card) => card.textContent?.includes('Uji sync') && card.textContent?.includes('Terkirim')
    )
  )
  check('Kartu transaksi menampilkan status Terkirim setelah sinkronisasi', true)

  await page.evaluate(async (visitId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('syncJobs', 'readwrite')
      const store = tx.objectStore('syncJobs')
      const get = store.get(visitId)
      get.onsuccess = () => {
        const job = get.result
        if (!job) {
          tx.abort()
          reject(new Error('job tidak ditemukan'))
          return
        }
        store.put({ ...job, nextAttemptAt: Date.now() - 1000 })
      }
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    db.close()
  }, autoVisitId)
  await page.evaluate(() => {
    window.location.hash = '#/device'
  })
  await page.waitForTimeout(300)
  await page.evaluate(() => {
    window.location.hash = '#/sync'
  })
  await page.waitForTimeout(400)
  await waitUntil(async () => {
    const state = await readSyncTestState(page, autoVisitId, autoItemId)
    return (
      state.job?.status === 'sent' &&
      state.visit?.syncState === 'synced' &&
      state.item?.syncState === 'synced'
    )
  }, 10000)
  const autoVisitRequests = syncRequests.filter((request) =>
    request.url.endsWith('/visits/visit-auto')
  )
  const autoItemRequests = syncRequests.filter((request) =>
    request.url.endsWith('/items/item-auto')
  )
  check(
    'Retry otomatis menjalankan transaksi terjadwal secara diam-diam',
    autoVisitRequests.length === 1 && autoItemRequests.length === 1,
    JSON.stringify({
      visitAuto: autoVisitRequests.length,
      itemAuto: autoItemRequests.length,
    })
  )

  // ===== Tahap 4: Riwayat dan audit =====
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-sync'
  })
  await page.waitForSelector('.field-audit-card')
  await page.waitForFunction(
    () => document.querySelector('.field-audit-card')?.textContent?.includes('Terkirim ke server'),
    null,
    { timeout: 8000 }
  )
  const auditTimelineText = await page.locator('.field-audit-card').innerText()
  const auditRows = await idbReadAll(page, 'auditLog')
  check(
    'Detail pembelian menampilkan timeline riwayat perubahan',
    auditTimelineText.includes('Jejak perubahan') &&
      auditTimelineText.includes('Terkirim ke server') &&
      auditRows.some((row) => row.visitId === syncVisitId && row.type === 'sync_succeeded'),
    auditTimelineText.replace(/\n/g, ' | ').slice(0, 220)
  )
  check(
    'Log audit tidak memuat token atau password',
    !JSON.stringify(auditRows).includes('test-token') &&
      !JSON.stringify(auditRows).includes('purchase-field-api-token') &&
      !/password\s*[:=]/i.test(JSON.stringify(auditRows))
  )

  // ===== Tahap 5b: Skema online utama — simpan langsung terkirim ke server =====
  await page.evaluate(() => {
    window.location.hash = '#/new'
  })
  await page.waitForSelector('.field-screen')
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Pembelian Online Langsung')
  const onlineSupplier = page.getByRole('combobox', { name: 'Cari supplier' })
  await onlineSupplier.click()
  await page
    .locator('.field-select__menu [role="option"]')
    .filter({ hasText: 'Supplier Uji' })
    .first()
    .click()
  const requestsBeforeOnlineSave = syncRequests.length
  await page.getByRole('button', { name: 'Simpan & lanjut ke barang' }).click()
  await waitUntil(
    () =>
      syncRequests
        .slice(requestsBeforeOnlineSave)
        .some(
          (request) =>
            request.method === 'PUT' &&
            /\/visits\//.test(request.url) &&
            !request.url.endsWith('/visits/visit-sync')
        ),
    8000
  )
  await page.waitForFunction(() => location.hash.includes('/item/'), null, { timeout: 8000 })
  await page.waitForSelector('.field-screen')
  await page.getByRole('button', { name: 'Produk baru' }).click()
  await page.locator('input[placeholder="Contoh: Lampu LED 12V"]').fill('Produk Online Langsung')
  await page
    .locator('.field-form__field', { hasText: 'Harga satuan' })
    .locator('input')
    .fill('12000')
  await page.getByRole('button', { name: 'Selesai', exact: true }).click()
  await waitUntil(
    () =>
      syncRequests
        .slice(requestsBeforeOnlineSave)
        .some((request) => request.method === 'PUT' && /\/items\//.test(request.url)),
    8000
  )
  await page.waitForFunction(() => /^#\/visit\//.test(location.hash), null, { timeout: 8000 })
  await page.waitForTimeout(400)
  const onlineSavedVisit = (await idbReadAll(page, 'visits')).find(
    (visit) => visit.name === 'Pembelian Online Langsung'
  )
  const onlineSavedItem = (await idbReadAll(page, 'items')).find(
    (item) => item.name === 'Produk Online Langsung'
  )
  check(
    'Mode online utama: simpan pembelian & barang langsung dikirim ke server',
    Boolean(
      onlineSavedVisit &&
      onlineSavedVisit.syncState === 'synced' &&
      onlineSavedVisit.dirty === false &&
      onlineSavedItem &&
      onlineSavedItem.syncState === 'synced' &&
      onlineSavedItem.dirty === false &&
      syncRequests
        .slice(requestsBeforeOnlineSave)
        .some((request) => request.method === 'PUT' && /\/visits\//.test(request.url)) &&
      syncRequests
        .slice(requestsBeforeOnlineSave)
        .some((request) => request.method === 'PUT' && /\/items\//.test(request.url))
    ),
    JSON.stringify({
      visit: [onlineSavedVisit?.syncState, onlineSavedVisit?.dirty],
      item: [onlineSavedItem?.syncState, onlineSavedItem?.dirty],
      requests: syncRequests.slice(requestsBeforeOnlineSave).length,
    })
  )

  // ===== Tahap 5c: Barang belum lengkap dan pembersihan status konflik lama =====
  const conflictVisitId = 'visit-conflict-fix'
  const conflictValidItemId = 'item-conflict-valid'
  const conflictBlankItemId = 'item-conflict-blank'
  await cleanupVisit(page, conflictVisitId)
  await idbApply(page, [
    {
      type: 'put',
      store: 'visits',
      value: testVisit({
        id: conflictVisitId,
        name: 'Pembelian konflik uji',
        supplierId: null,
        supplierName: 'Supplier Konflik Unik',
        supplierInvoiceNumber: 'INV-CONFLICT-UNIK',
        invoiceDate: '2026-12-29',
        submitStatus: 'conflict',
        submitMessage: 'Penyelesaian pembelian ditahan karena data belum lengkap.',
        submitBlockers: [
          {
            type: 'product',
            itemId: conflictBlankItemId,
            message: 'Pilih produk terdaftar atau kandidat produk baru.',
          },
        ],
        syncState: 'synced',
        dirty: false,
      }),
    },
    {
      type: 'put',
      store: 'items',
      value: testItem(conflictVisitId, {
        id: conflictValidItemId,
        name: 'Barang valid konflik unik',
        productRef: crypto.randomUUID(),
      }),
    },
    {
      type: 'put',
      store: 'items',
      value: testItem(conflictVisitId, {
        id: conflictBlankItemId,
        name: 'Barang baru',
        productId: null,
        productRef: null,
        pricePerUnit: 0,
      }),
    },
  ])
  await page.evaluate((visitId) => {
    window.location.hash = `#/visit/${visitId}`
  }, conflictVisitId)
  await page.waitForSelector('.field-issue-card')
  await page.waitForTimeout(600)
  const conflictSnapshot = await page.evaluate(() => ({
    summaryState:
      document.querySelector('.field-summary-card .field-state')?.textContent?.trim() ?? '',
    issueCard: document.querySelector('.field-issue-card')?.textContent ?? '',
    itemCards: [...document.querySelectorAll('.field-item-card')].map(
      (card) => card.textContent ?? ''
    ),
    submitCard: document.querySelector('.field-submit-card')?.textContent ?? '',
  }))
  check(
    'Barang placeholder yang belum lengkap ditandai di kartu barang dan daftar perbaikan',
    conflictSnapshot.summaryState === 'Perlu diperbaiki' &&
      conflictSnapshot.issueCard.includes('Barang baru belum lengkap: produk') &&
      conflictSnapshot.itemCards.some((text) => text.includes('Belum lengkap')) &&
      conflictSnapshot.submitCard.includes('Pembelian perlu diperbaiki'),
    JSON.stringify({
      state: conflictSnapshot.summaryState,
      issue: conflictSnapshot.issueCard.replace(/\n/g, ' | ').slice(0, 160),
      cards: conflictSnapshot.itemCards.map((text) => text.replace(/\n/g, ' | ').slice(0, 80)),
    })
  )

  await page.locator('.field-submit-card .field-button').click()
  await page.waitForSelector('.field-alert-dialog')
  const conflictSubmitModal = await page.locator('.field-alert-dialog').innerText()
  check(
    'Selesaikan dengan barang belum lengkap menampilkan modal rincian yang sesuai',
    conflictSubmitModal.includes('Terjadi kesalahan') &&
      conflictSubmitModal.includes('Pembelian belum bisa diselesaikan') &&
      conflictSubmitModal.includes('Barang baru belum lengkap: produk'),
    conflictSubmitModal.replace(/\n/g, ' | ').slice(0, 220)
  )
  await page.locator('.field-alert-dialog .field-alert-close').click()
  await page.waitForSelector('.field-alert-dialog', { state: 'detached' })

  await page.evaluate(
    ({ visitId, itemId }) => {
      window.location.hash = `#/visit/${visitId}/item/${itemId}`
    },
    { visitId: conflictVisitId, itemId: conflictBlankItemId }
  )
  await page.waitForSelector('.field-screen')
  await page.getByRole('button', { name: 'Hapus barang', exact: true }).click()
  await page.waitForSelector('.field-confirm-dialog')
  await page
    .locator('.field-confirm-dialog')
    .getByRole('button', { name: 'Hapus barang', exact: true })
    .click()
  await page.waitForFunction((visitId) => location.hash === `#/visit/${visitId}`, conflictVisitId, {
    timeout: 6000,
  })
  await page.waitForTimeout(700)
  const fixedConflict = await page.evaluate(() => ({
    summaryState:
      document.querySelector('.field-summary-card .field-state')?.textContent?.trim() ?? '',
    itemCards: [...document.querySelectorAll('.field-item-card')].map(
      (card) => card.textContent ?? ''
    ),
    submitCard: document.querySelector('.field-submit-card')?.textContent ?? '',
    issueCard: Boolean(document.querySelector('.field-issue-card')),
  }))
  check(
    'Setelah barang bermasalah dihapus, status lama hilang dan pembelian siap dikirim',
    fixedConflict.summaryState === 'Data lengkap' &&
      fixedConflict.itemCards.every((text) => !text.includes('Belum lengkap')) &&
      fixedConflict.submitCard.includes('Selesaikan pembelian?') &&
      !fixedConflict.submitCard.includes('Pembelian perlu diperbaiki') &&
      fixedConflict.issueCard === false,
    JSON.stringify({
      state: fixedConflict.summaryState,
      submit: fixedConflict.submitCard.replace(/\n/g, ' | ').slice(0, 140),
      issueCard: fixedConflict.issueCard,
    })
  )

  check('Tidak ada error console/runtime', errors.length === 0, errors.slice(0, 3).join(' | '))
  await browser.close()
  server.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks lulus`)
  if (failed.length) process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
