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

    const storeNames = ['meta', 'visits', 'items', 'photos', 'measurements']
    await new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite')
      tx.objectStore('meta').put({
        key: 'user',
        value: { id: ownerId, username: 'tester', fullName: 'Tester', role: 'procurement' },
      })
      tx.objectStore('meta').put({ key: 'measureGuideSeen', value: true })
      tx.objectStore('meta').put({ key: 'deviceId', value: 'device-test' })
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
    errors.push(text)
  })
  await page.addInitScript(() => localStorage.setItem('purchase-field-api-token', 'test-token'))
  await page.goto(BASE)
  await page.waitForSelector('.field-app', { timeout: 10000 })
  const seeded = await seed(page)
  await page.reload()
  await page.waitForSelector('.field-app')
  check('Seed lokal siap', seeded.itemCount === 4 && seeded.photoCount === 5)

  // Fast flow item baru
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-fast'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  const sectionOrder = await page.evaluate(() =>
    [...document.querySelectorAll('.field-screen > .field-form__section, .field-screen > details')]
      .map((node) => node.querySelector('h3, summary strong')?.textContent?.trim())
      .filter(Boolean)
  )
  check(
    'Urutan utama produk → jumlah → harga → lengkapi nanti',
    sectionOrder[0] === 'Produk' &&
      sectionOrder[1] === 'Jumlah' &&
      sectionOrder[2] === 'Harga' &&
      sectionOrder[3] === 'Lengkapi nanti',
    sectionOrder.join(' | ')
  )
  const laterOpen = await page.locator('details.field-later').evaluate((el) => el.open)
  check('Bagian Lengkapi nanti tertutup secara default', laterOpen === false)
  const progressText = await page
    .locator('.item-progress')
    .innerText()
    .catch(() => '')
  check(
    'Checklist progres barang fokus ke produk, harga, dan opsional',
    progressText.includes('Produk') &&
      progressText.includes('Harga') &&
      progressText.includes('Opsional'),
    progressText.replace(/\n/g, ' | ')
  )
  await page.locator('details.field-later summary').first().click()
  await page.waitForTimeout(250)
  await page.waitForTimeout(300)
  const measureDisabled = await page
    .getByRole('button', { name: 'Ukur dari foto' })
    .isDisabled()
    .catch(() => false)
  const measureNote = await page
    .locator('.item-measure-cta .field-note')
    .innerText()
    .catch(() => '')
  check(
    'Tombol ukur menuntun ambil foto dulu sebelum mulai mengukur',
    measureDisabled && measureNote.includes('Ambil minimal satu foto'),
    `disabled=${measureDisabled} note=${measureNote}`
  )
  const photoTileText = await page.locator('.field-photo-tile__body').first().innerText()
  check(
    'Status foto PWA tidak mengklaim aman di HP',
    photoTileText.includes('Tersimpan di perangkat (PWA)') &&
      !photoTileText.includes('Foto aman di HP'),
    photoTileText.replace(/\n/g, ' ')
  )

  // Validasi gagal tidak menambah item
  await page.getByRole('button', { name: 'Simpan & tambah barang' }).click()
  await page.waitForTimeout(200)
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
    'Simpan gagal validasi tidak membuat item kosong',
    afterInvalid === seeded.itemCount,
    `${afterInvalid}`
  )
  await page.locator('input[placeholder="Contoh: Lampu LED 12V"]').fill('Produk cepat')
  await page.locator('.field-form__field', { hasText: 'Jumlah barang' }).locator('input').fill('3')
  await page
    .locator('.field-form__field', { hasText: 'Harga satuan' })
    .locator('input')
    .fill('15000')
  await page.getByRole('button', { name: 'Simpan & tambah barang' }).click()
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
    const qtyInput = [...document.querySelectorAll('.field-form__field')]
      .find((field) => field.textContent?.includes('Jumlah barang'))
      ?.querySelector('input')
    const priceInput = [...document.querySelectorAll('.field-form__field')]
      .find((field) => field.textContent?.includes('Harga satuan'))
      ?.querySelector('input')
    return {
      name: nameInput ? nameInput.value : null,
      qty: qtyInput ? qtyInput.value : null,
      price: priceInput ? priceInput.value : null,
    }
  })
  check(
    'Editor barang baru dimulai kosong setelah Simpan & tambah barang',
    freshItemForm.name === '' && freshItemForm.qty === '1' && freshItemForm.price === '',
    JSON.stringify(freshItemForm)
  )

  // Offline interaction
  await context.setOffline(true)
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1'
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
    'Antrean Perlu dilengkapi menampilkan foto & dimensi yang kurang',
    issueText.includes('foto ukur') && issueText.includes('dimensi'),
    issueText.slice(0, 200).replace(/\n/g, ' | ')
  )
  const submitDisabled = await page
    .getByRole('button', { name: 'Selesaikan Pembelian' })
    .isDisabled()
  check('Finalisasi lokal terkunci saat checklist belum siap', submitDisabled)
  const photoAction = page.locator('.field-issue-item.is-photos .field-button').first()
  await photoAction.click()
  await page.waitForTimeout(500)
  check('Aksi masalah foto menuju bagian foto item', page.url().includes('/photos'))
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1'
  })
  await page.waitForSelector('.field-issue-card')
  const dimAction = page.locator('.field-issue-item.is-dimensions .field-button').first()
  await dimAction.click()
  await page.waitForTimeout(500)
  const measureSectionVisible = await page.locator('.item-measure-section').isVisible()
  check(
    'Aksi masalah dimensi langsung menuju bagian Ukuran',
    measureSectionVisible && page.url().includes('/dimensions')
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
      (await page.locator('.field-app').innerText()).toLowerCase().includes('siap dikirim'),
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

  await page.getByRole('button', { name: 'Duplikat sebagai varian lain' }).click()
  await page.waitForSelector('.field-duplicate-panel')
  const duplicateSearchField = page
    .locator('.field-duplicate-panel .field-form__field', { hasText: 'Cari varian' })
    .locator('input')
  check('Panel duplikat menyediakan pencarian varian', await duplicateSearchField.count())
  await page
    .locator('.field-duplicate-panel .field-form__field', { hasText: 'Varian tujuan' })
    .locator('select')
    .selectOption('__new__')
  await page
    .locator('.field-duplicate-panel .field-form__field', { hasText: 'Nama varian baru' })
    .locator('input')
    .fill('Merah')
  await page
    .locator('.field-duplicate-panel .field-form__field', { hasText: 'Kode varian' })
    .locator('input')
    .fill('MERAH-1')
  await page.getByRole('button', { name: 'Buat duplikat varian' }).click()
  await page.waitForFunction(
    () => location.hash.includes('/item/') && !location.hash.includes('item-ready'),
    null,
    { timeout: 6000 }
  )
  await page.waitForTimeout(500)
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
      title: document.querySelector('.field-screen-head h2')?.textContent ?? '',
      itemCount: items.length,
    }
  }, variantDuplicateId)
  check(
    'Duplikat varian membuat item baru dengan data umum, ukuran, dan harga tersalin',
    Boolean(
      duplicateSnapshot.duplicate &&
      variantDuplicateId !== 'item-ready' &&
      duplicateSnapshot.duplicate.name === 'Barang siap' &&
      duplicateSnapshot.duplicate.variantName === 'Merah' &&
      duplicateSnapshot.duplicate.variantCode === 'MERAH-1' &&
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
    })
  )
  check(
    'Duplikat varian berstatus draft dirty dan tidak menyalin foto',
    Boolean(
      duplicateSnapshot.duplicate &&
      duplicateSnapshot.duplicate.version === 1 &&
      duplicateSnapshot.duplicate.dirty === true &&
      duplicateSnapshot.duplicate.syncState === 'pending' &&
      duplicateSnapshot.duplicate.syncError === null &&
      duplicateSnapshot.sourcePhotoCount === 2 &&
      duplicateSnapshot.duplicatePhotoCount === 0
    ),
    `photos ${duplicateSnapshot.sourcePhotoCount}/${duplicateSnapshot.duplicatePhotoCount}, sync=${duplicateSnapshot.duplicate?.syncState}`
  )
  check(
    'Judul item menampilkan produk dan varian',
    duplicateSnapshot.title.includes('Barang siap — Merah'),
    duplicateSnapshot.title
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
    reloadedVariant.variantName === 'Merah' &&
      reloadedVariant.variantCode === 'MERAH-1' &&
      reloadedVariant.title.includes('Barang siap — Merah'),
    JSON.stringify(reloadedVariant)
  )

  await page
    .locator('.field-photo-tile')
    .first()
    .getByRole('button', { name: /Ambil|Tambah/ })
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
      duplicateIds: photos.filter((row) => row.itemId === newId).map((row) => row.id),
      sourcePhotos: photos.filter((row) => row.itemId === 'item-ready').length,
    }
  }, variantDuplicateId)
  check(
    'Foto varian duplikat tersimpan terpisah dari foto item asal',
    independentPhoto.duplicatePhotos === 1 && independentPhoto.sourcePhotos === 2,
    JSON.stringify(independentPhoto)
  )

  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-ready/item/item-ready'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Duplikat sebagai varian lain' }).click()
  await page.waitForSelector('.field-duplicate-panel')
  const siblingVariantOptions = await page
    .locator('.field-duplicate-panel .field-form__field', { hasText: 'Varian tujuan' })
    .locator('select option')
    .allTextContents()
  check(
    'Varian yang sudah dibuat muncul sebagai pilihan duplikat',
    siblingVariantOptions.some((label) => label.includes('Merah')),
    siblingVariantOptions.join(' | ')
  )
  await page.locator('.field-duplicate-panel').getByRole('button', { name: 'Batal' }).click()

  // Measure auto-detection in browser
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-measure'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(400)
  if (
    !(await page
      .locator('details.field-later summary')
      .first()
      .evaluate((el) => el.parentElement?.open))
  ) {
    await page.locator('details.field-later summary').first().click()
    await page.waitForTimeout(200)
  }
  await page.getByRole('button', { name: 'Ukur dari foto' }).click()
  await page.waitForSelector('.measure-screen')
  await page.waitForTimeout(1200)
  const detected = await page.locator('.measure-detection-note.is-found').count()
  const detectText = detected
    ? await page.locator('.measure-detection-note.is-found').innerText()
    : await page.locator('.measure-detection-note').allTextContents()
  check(
    'Deteksi kartu offline berjalan di browser dan menampilkan sudut',
    detected > 0 && detectText.includes('Kartu terdeteksi otomatis'),
    JSON.stringify(detectText)
  )
  const measureGuideLines = await page.locator('.measure-guide-line').count()
  check('Garis bantu grid tampil di viewport ukur', measureGuideLines === 4, `${measureGuideLines}`)
  const manualFallback = await page.getByRole('button', { name: 'Garis kartu manual' }).count()
  check('Fallback garis kartu manual tersedia', manualFallback > 0)
  const placementText = (
    await page
      .locator('.measure-placement')
      .innerText()
      .catch(() => '')
  ).toLowerCase()
  const confirmBox = page.locator('.measure-confirm input[type="checkbox"]')
  check(
    'Panel cek posisi kartu & konfirmasi datar tersedia',
    placementText.includes('cek posisi kartu') &&
      placementText.includes('sisi kartu lurus') &&
      (await confirmBox.count()) === 1,
    placementText.slice(0, 180).replace(/\n/g, ' | ')
  )

  // Satu garis barang hanya berlaku untuk dimensi aktif
  await dragLine(page, { x: 0.32, y: 0.3714 }, { x: 0.72, y: 0.3714 })
  const scrollAfterLine = await page.evaluate(() => {
    const viewport = document.querySelector('.measure-viewport')
    const style = viewport ? getComputedStyle(viewport) : null
    return {
      locked: Boolean(viewport?.classList.contains('is-scroll')),
      pointerEvents: style?.pointerEvents ?? '',
      toggle: document.querySelector('.measure-input-toggle')?.textContent?.trim() ?? '',
      hint: document.querySelector('.measure-hint')?.textContent?.trim() ?? '',
    }
  })
  check(
    'Setelah garis selesai mode gulir aktif agar geser layar tidak menarik garis',
    scrollAfterLine.locked &&
      scrollAfterLine.pointerEvents === 'none' &&
      scrollAfterLine.toggle === 'Gambar' &&
      scrollAfterLine.hint.includes('Mode gulir'),
    JSON.stringify(scrollAfterLine)
  )
  await page.locator('.measure-input-toggle').click()
  await page.waitForTimeout(150)
  const afterToggleDraw = await page.evaluate(() => ({
    locked: document.querySelector('.measure-viewport')?.classList.contains('is-scroll'),
    toggle: document.querySelector('.measure-input-toggle')?.textContent?.trim() ?? '',
    hint: document.querySelector('.measure-hint')?.textContent?.trim() ?? '',
  }))
  check(
    'Tombol Gambar mengembalikan mode tarik garis',
    afterToggleDraw.locked === false &&
      afterToggleDraw.toggle === 'Gulir' &&
      afterToggleDraw.hint.includes('Tarik garis dari ujung ke ujung'),
    JSON.stringify(afterToggleDraw)
  )
  await page.locator('.measure-input-toggle').click()
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(400)
  const blockedNotice = await page
    .locator('.measure-screen .field-inline-notice')
    .innerText()
    .catch(() => '')
  const stepAfterBlocked = await page
    .locator('.measure-result__meta')
    .innerText()
    .catch(() => '')
  check(
    'Hasil terblokir sebelum konfirmasi posisi kartu',
    blockedNotice.includes('Centang konfirmasi') && stepAfterBlocked.includes('Langkah 2'),
    `${blockedNotice} | ${stepAfterBlocked.replace(/\n/g, ' ')}`
  )
  await confirmBox.check()
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  const measureFields = async () =>
    page
      .locator('.measure-field')
      .evaluateAll((fields) =>
        Object.fromEntries(
          fields.map((field) => [
            field.querySelector('span')?.textContent?.trim() ?? '',
            Number(field.querySelector('input')?.value),
          ])
        )
      )
  let fields = await measureFields()
  check(
    'Kartu terdeteksi offline: satu garis menghitung Panjang saja (~20 cm, galat ≤4 mm)',
    Math.abs(fields['Panjang (cm)'] - 20) <= 0.4,
    JSON.stringify(fields)
  )
  const rowsAfterFirst = await page.evaluate(async (itemId) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('purchase-field-v1')
      q.onsuccess = () => r(q.result)
    })
    const rows = await new Promise((r) => {
      const q = db.transaction('measurements').objectStore('measurements').getAll()
      q.onsuccess = () => r(q.result)
    })
    db.close()
    return rows
      .filter((row) => row.itemId === itemId)
      .map((row) => ({
        kind: row.kind,
        mode: row.mode,
        quality: row.quality,
        corners: row.points?.corners?.length ?? 0,
        photoSha256: row.photoSha256,
      }))
  }, 'item-measure')
  check(
    'Measurement menyimpan geometri kartu (corners) + photoSha256 dan hanya dimensi aktif',
    rowsAfterFirst.length === 1 &&
      rowsAfterFirst[0].kind === 'length' &&
      rowsAfterFirst[0].corners === 4 &&
      rowsAfterFirst[0].quality === 'estimate' &&
      Boolean(rowsAfterFirst[0].photoSha256),
    JSON.stringify(rowsAfterFirst)
  )
  const firstNext = await page
    .locator('.measure-next-kind')
    .innerText()
    .catch(() => '')
  check(
    'Hasil ukur pertama menuntun ukuran berikutnya',
    firstNext.includes('Ukuran belum lengkap (1/3)') &&
      firstNext.includes('Ukur Lebar') &&
      firstNext.includes('Ukur Tinggi'),
    firstNext.replace(/\n/g, ' | ')
  )
  await page.getByRole('button', { name: /^Ukur Lebar/ }).click()
  await page.waitForTimeout(250)
  await dragLine(page, { x: 0.5, y: 0.3143 }, { x: 0.5, y: 0.4571 })
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  fields = await measureFields()
  const rowsAfterSecond = await page.evaluate(async (itemId) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('purchase-field-v1')
      q.onsuccess = () => r(q.result)
    })
    const rows = await new Promise((r) => {
      const q = db.transaction('measurements').objectStore('measurements').getAll()
      q.onsuccess = () => r(q.result)
    })
    db.close()
    return rows
      .filter((row) => row.itemId === itemId)
      .map((row) => row.kind)
      .sort()
  }, 'item-measure')
  check(
    'Tombol lanjut mengukur Lebar memakai ulang kartu terdeteksi tanpa mengarang Tinggi',
    Math.abs(fields['Lebar (cm)'] - 5) <= 0.4 &&
      rowsAfterSecond.length === 2 &&
      rowsAfterSecond.includes('length') &&
      rowsAfterSecond.includes('width') &&
      !rowsAfterSecond.includes('height'),
    `${JSON.stringify(fields)} rows=${JSON.stringify(rowsAfterSecond)}`
  )
  const secondNext = await page
    .locator('.measure-next-kind')
    .innerText()
    .catch(() => '')
  const heightButtonLabel = await page
    .getByRole('button', { name: /^Ukur Tinggi/ })
    .innerText()
    .catch(() => '')
  check(
    'Langkah berikutnya menuntun Tinggi dari foto Depan',
    secondNext.includes('Ukuran belum lengkap (2/3)') &&
      heightButtonLabel.includes('Tinggi') &&
      heightButtonLabel.includes('Depan'),
    `${secondNext.replace(/\n/g, ' | ')} | ${heightButtonLabel}`
  )
  await page.getByRole('button', { name: /^Ukur Tinggi/ }).click()
  await page.waitForFunction(
    () => {
      const hint = document.querySelector('.measure-hint')?.textContent ?? ''
      return hint.includes('Tinggi') && hint.includes('foto Depan')
    },
    { timeout: 6000 }
  )
  await page.waitForTimeout(200)
  await confirmBox.check()
  await dragLine(page, { x: 0.5, y: 0.3286 }, { x: 0.5, y: 0.4429 })
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  fields = await measureFields()
  const rowsAfterThird = await page.evaluate(async (itemId) => {
    const db = await new Promise((r) => {
      const q = indexedDB.open('purchase-field-v1')
      q.onsuccess = () => r(q.result)
    })
    const rows = await new Promise((r) => {
      const q = db.transaction('measurements').objectStore('measurements').getAll()
      q.onsuccess = () => r(q.result)
    })
    db.close()
    return rows
      .filter((row) => row.itemId === itemId)
      .map((row) => row.kind)
      .sort()
  }, 'item-measure')
  const completeNotice = await page
    .locator('.measure-next-kind.is-complete')
    .innerText()
    .catch(() => '')
  check(
    'Tinggi terukur dari foto Depan dan semua ukuran dinyatakan lengkap',
    Math.abs(fields['Tinggi (cm)'] - 4.25) <= 0.4 &&
      rowsAfterThird.length === 3 &&
      rowsAfterThird.includes('height') &&
      completeNotice.includes('Semua ukuran sudah terisi (3/3)'),
    `${JSON.stringify(fields)} rows=${JSON.stringify(rowsAfterThird)} notice=${completeNotice.replace(/\n/g, ' | ')}`
  )
  const applyButtons = await page.getByRole('button', { name: /^Terapkan ke barang/ }).count()
  check(
    'Tidak ada tombol terapkan ganda pada hasil ukur',
    applyButtons === 1,
    `${applyButtons} tombol`
  )
  await page.getByRole('button', { name: 'Terapkan ke barang' }).click()
  await page.waitForTimeout(700)
  const applied = await page.evaluate(() => ({
    measureOpen: Boolean(document.querySelector('.measure-screen')),
    summary: document.querySelector('.field-later__state')?.textContent ?? '',
    values: [...document.querySelectorAll('.item-dimension-grid input')].map((input) =>
      Number(input.value.replace(',', '.'))
    ),
  }))
  check(
    'Terapkan ke barang mengisi semua ukuran dan menutup layar ukur',
    !applied.measureOpen &&
      applied.summary.includes('ukuran 3/3') &&
      applied.values.length === 3 &&
      applied.values.every((value) => value > 0),
    JSON.stringify(applied)
  )

  // Fallback manual
  await page.getByRole('button', { name: 'Ukur dari foto' }).click()
  await page.waitForSelector('.measure-screen')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Garis kartu manual' }).click()
  await page.waitForTimeout(250)
  const fallbackManual = await page.locator('.measure-hint').innerText()
  check(
    'Fallback manual kembali ke langkah kartu',
    fallbackManual.includes('Tarik garis pada sisi kartu')
  )
  await page.locator('.measure-screen .field-back').click()
  await page.waitForTimeout(300)

  // Bentuk tersimpan (bukan default) memilih dimensi aktif yang valid saat layar ukur dibuka ulang
  await page.evaluate(async (itemId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    await new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readwrite')
      tx.objectStore('meta').put({ key: `measureShape:${itemId}`, value: 'cylinder' })
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  }, 'item-measure')
  await page.getByRole('button', { name: 'Ukur dari foto' }).click()
  await page.waitForSelector('.measure-screen')
  await page.waitForFunction(
    () => {
      const active = document.querySelector('.measure-dimension-row .field-choice.is-active')
      return Boolean(active?.textContent?.trim().startsWith('Diameter'))
    },
    { timeout: 6000 }
  )
  await page.waitForTimeout(400)
  const reopenedShape = await page.evaluate(() => ({
    active:
      document
        .querySelector('.measure-dimension-row .field-choice.is-active')
        ?.textContent?.trim() ?? '',
    hint: document.querySelector('.measure-hint')?.textContent?.trim() ?? '',
    dims: [...document.querySelectorAll('.measure-dimension-row .field-choice')].map((button) =>
      button.textContent.trim()
    ),
  }))
  check(
    'Bentuk Tabung tersimpan memilih Diameter saat dibuka ulang',
    reopenedShape.active.startsWith('Diameter') &&
      reopenedShape.dims.length === 2 &&
      reopenedShape.hint.includes('Diameter'),
    JSON.stringify(reopenedShape)
  )
  await page.locator('.measure-screen .field-back').click()
  await page.waitForTimeout(300)

  // Camera fallback in headless
  await page.evaluate(() => {
    window.location.hash = '#/visit/visit-1/item/item-fast'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(500)
  const captureButton = page
    .locator('.field-photo-tile')
    .first()
    .getByRole('button', { name: /Ambil|Tambah/ })
  await captureButton.click()
  await page.waitForSelector('.camera-modal')
  await page.waitForTimeout(1200)
  const cameraText = await page.locator('.camera-modal').innerText()
  const fallbackButton = await page.getByRole('button', { name: /Kamera sistem/ }).count()
  check(
    'Kamera dalam aplikasi menangani error/izin dan menawarkan kamera sistem',
    fallbackButton > 0 && (cameraText.includes('kamera') || cameraText.includes('Ambil foto')),
    cameraText.slice(0, 180).replace(/\n/g, ' | ')
  )
  const liveCameraCheck = await page
    .locator('.camera-live-check')
    .innerText()
    .catch(() => '')
  check(
    'Pratinjau kamera menampilkan cek kartu langsung',
    liveCameraCheck.toLowerCase().includes('kartu') &&
      (await page.locator('.camera-live-check').count()) === 1,
    liveCameraCheck.replace(/\n/g, ' | ')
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
    'Panduan kamera hanya area barang + pengingat kartu sebidang, tanpa bingkai/orientasi kartu',
    Boolean(
      guideState &&
      guideState.hasObjectArea &&
      guideState.objectInside &&
      guideState.hintInside &&
      guideState.guideInStage &&
      !guideState.hasCardGuide &&
      guideState.orientationButtons === 0 &&
      guideState.cameraGridLines === 4 &&
      guideState.hintText.includes('sebidang') &&
      guideState.hintText.includes('dideteksi otomatis')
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
      .getByRole('button', { name: /Ambil|Tambah/ })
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
      const live = rect('.camera-live-check')
      const hint = rect('.camera-guide__hint')
      const shutter = rect('.camera-shutter')
      const head = rect('.camera-modal__head')
      const controls = rect('.camera-controls')
      const video = document.querySelector('.camera-preview__video')
      if (
        !preview ||
        !stage ||
        !guide ||
        !object ||
        !live ||
        !hint ||
        !shutter ||
        !head ||
        !controls
      ) {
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
          inside(live, guide) &&
          inside(hint, guide) &&
          live.top >= head.bottom - 0.5 &&
          hint.bottom <= controls.top + 0.5 &&
          !overlap(object, live) &&
          !overlap(live, hint) &&
          object.height >= 40 &&
          noCardGuide &&
          viewportOk,
        preview,
        stage: [Math.round(stage.width), Math.round(stage.height)],
        objectHeight: Math.round(object.height),
        stageMaximized,
        captionsClear: live.top >= head.bottom - 0.5 && hint.bottom <= controls.top + 0.5,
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
    .getByRole('button', { name: /Ambil|Tambah/ })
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

  // Foto dokumentasi tanpa kartu + mode ukur manual
  const docsSectionVisible = await page.locator('.field-photo-docs').isVisible()
  const docsSectionText = await page.locator('.field-photo-docs').innerText()
  check(
    'Bagian foto dokumentasi opsional tanpa kartu tersedia',
    docsSectionVisible &&
      docsSectionText.includes('Foto dokumentasi') &&
      docsSectionText.includes('tanpa kartu') &&
      docsSectionText.includes('tetap ikut sinkron'),
    docsSectionText.replace(/\n/g, ' | ').slice(0, 180)
  )
  await page.getByRole('button', { name: 'Ambil dokumentasi' }).click()
  await page.waitForSelector('.camera-modal')
  await page.waitForTimeout(700)
  const docCameraState = await page.evaluate(() => ({
    label: document.querySelector('.camera-modal')?.getAttribute('aria-label') ?? '',
    liveCheck: Boolean(document.querySelector('.camera-live-check')),
    cardGuide: Boolean(document.querySelector('.camera-guide__card')),
    hint: document.querySelector('.camera-guide__hint')?.textContent?.trim() ?? '',
    title: document.querySelector('.camera-modal__title')?.textContent?.trim() ?? '',
  }))
  check(
    'Kamera dokumentasi tidak memakai deteksi atau panduan kartu',
    docCameraState.label.includes('dokumentasi') &&
      !docCameraState.liveCheck &&
      !docCameraState.cardGuide &&
      docCameraState.hint.includes('tanpa kartu acuan') &&
      docCameraState.title.includes('Foto dokumentasi'),
    JSON.stringify(docCameraState)
  )
  await page.locator('.camera-shutter').click()
  await page.waitForTimeout(450)
  const useDocAnyway = page.getByRole('button', { name: 'Tetap pakai foto ini' })
  if (await useDocAnyway.isVisible().catch(() => false)) {
    await useDocAnyway.click()
  }
  await page.waitForSelector('.camera-modal', { state: 'detached', timeout: 5000 })
  await waitUntil(async () => (await page.locator('.field-photo-doc').count()) >= 1, 8000)
  await page.waitForFunction(
    () => !document.querySelector('.field-photo-docs .field-photo-tile__busy'),
    null,
    { timeout: 8000 }
  )
  const docPhotoState = await page.evaluate(async () => {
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
      docs: photos.filter((row) => row.itemId === 'item-fast' && row.side === 'documentation')
        .length,
      blobs: photos.filter(
        (row) =>
          row.itemId === 'item-fast' &&
          row.side === 'documentation' &&
          row.blob instanceof Blob &&
          row.blob.size > 0
      ).length,
      tiles: document.querySelectorAll('.field-photo-doc').length,
      requirement: document
        .querySelector('.field-photo-requirement-head')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim(),
    }
  })
  check(
    'Foto dokumentasi tersimpan lokal dan tidak dihitung syarat foto ukur',
    docPhotoState.docs === 1 &&
      docPhotoState.blobs === 1 &&
      docPhotoState.tiles === 1 &&
      docPhotoState.requirement.includes('opsional'),
    JSON.stringify(docPhotoState)
  )

  await page.locator('.item-measure-mode .field-choice', { hasText: 'Manual (penggaris)' }).click()
  await page.waitForTimeout(350)
  const manualModeState = await page.evaluate(() => ({
    active:
      document.querySelector('.item-measure-mode .field-choice.is-active')?.textContent?.trim() ??
      '',
    requirement:
      document
        .querySelector('.field-photo-requirement-head')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim() ?? '',
    requiredBadges: document.querySelectorAll('.field-photo-tile.is-required').length,
    note: document.querySelector('.item-measure-mode .field-note')?.textContent?.trim() ?? '',
    progress: document.querySelector('.item-progress')?.innerText ?? '',
  }))
  check(
    'Mode manual membuat foto ukur berkartu tidak wajib',
    manualModeState.active.includes('Manual') &&
      manualModeState.requirement.includes('opsional') &&
      manualModeState.requiredBadges === 0 &&
      manualModeState.note.includes('foto ukur tidak wajib') &&
      manualModeState.progress.includes('Opsional'),
    JSON.stringify(manualModeState)
  )
  const manualInputs = page.locator('.item-dimension-grid input')
  await manualInputs.nth(0).fill('20')
  await manualInputs.nth(1).fill('10')
  await manualInputs.nth(2).fill('12')
  await page.getByRole('button', { name: 'Simpan barang' }).click()
  await page.waitForFunction(() => location.hash === '#/visit/visit-1', null, {
    timeout: 6000,
  })
  await page.waitForTimeout(500)
  const manualSavedState = await page.evaluate(async () => {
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
    const item = items.find((row) => row.id === 'item-fast')
    const card = [...document.querySelectorAll('.field-item-card')].find((node) =>
      node.textContent?.includes('Produk cepat')
    )
    return {
      measureMethod: item?.measureMethod ?? null,
      shape: item?.shape ?? null,
      lengthMm: item?.lengthMm ?? null,
      widthMm: item?.widthMm ?? null,
      heightMm: item?.heightMm ?? null,
      docs: photos.filter((row) => row.itemId === 'item-fast' && row.side === 'documentation')
        .length,
      cardText: card?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    }
  })
  check(
    'Simpan manual menyimpan metode, bentuk, dimensi, dan foto dokumentasi',
    manualSavedState.measureMethod === 'manual' &&
      manualSavedState.shape === 'box' &&
      manualSavedState.lengthMm === 200 &&
      manualSavedState.widthMm === 100 &&
      manualSavedState.heightMm === 120 &&
      manualSavedState.docs === 1 &&
      manualSavedState.cardText.includes('Siap') &&
      manualSavedState.cardText.includes('manual') &&
      manualSavedState.cardText.includes('1 dokumentasi'),
    JSON.stringify(manualSavedState)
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
    const routes = [
      '#/',
      '#/visit/visit-1',
      '#/visit/visit-1/item/item-fast',
      '#/visit/visit-1/item/item-measure',
    ]
    let overflow = false
    let detail = ''
    for (const hash of routes) {
      await page.evaluate((value) => {
        window.location.hash = value
      }, hash)
      await page.waitForTimeout(250)
      if (hash.includes('item-measure')) {
        const details = page.locator('details.field-later')
        if (await details.count()) {
          const open = await details.evaluate((el) => el.open)
          if (!open) await details.locator('summary').click()
        }
        const button = page.getByRole('button', { name: 'Ukur dari foto' })
        if (await button.count()) {
          await button.click()
          await page.waitForTimeout(650)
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
      if (hash.includes('item-measure') && (await page.locator('.measure-screen').count())) {
        await page.locator('.measure-screen .field-back').click()
        await page.waitForTimeout(150)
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
      tabs: [...nav.querySelectorAll('a')].map((link) => ({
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
    'Bottom nav 3 tab tampil di layar utama dengan Beranda aktif',
    Boolean(
      bottomNavHome &&
      bottomNavHome.position === 'fixed' &&
      bottomNavHome.rect.bottom === bottomNavHome.viewportHeight &&
      bottomNavHome.rect.height >= 56 &&
      bottomNavHome.tabs.length === 3 &&
      bottomNavHome.tabs[0].label.includes('Beranda') &&
      bottomNavHome.tabs[1].label.includes('Sinkron') &&
      bottomNavHome.tabs[1].ariaLabel.includes('transaksi belum dikirim') &&
      bottomNavHome.tabs[2].label.includes('Perangkat') &&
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
      syncTab.heading === 'Kirim data lapangan' &&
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
  await page.getByRole('button', { name: 'Duplikat sebagai varian lain' }).click()
  await page.waitForSelector('.field-duplicate-panel')
  const panelBack = await page.evaluate(() => window.__purchaseHandleBack?.() ?? null)
  await page.waitForTimeout(250)
  const panelClosed = await page.evaluate(() => ({
    panel: Boolean(document.querySelector('.field-duplicate-panel')),
    hash: window.location.hash,
  }))
  check(
    'Back Android menutup panel duplikat tanpa keluar dari item',
    panelBack === true && !panelClosed.panel && panelClosed.hash.includes('/item/item-ready'),
    `handled=${panelBack} panel=${panelClosed.panel} hash=${panelClosed.hash}`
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

  // Negara dipilih lewat nama, bukan kode ISO manual
  await page.locator('details.field-later summary').first().click()
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'Batch baru' }).click()
  await page
    .locator('.field-form__field', { hasText: 'Tipe pembelian' })
    .first()
    .locator('select')
    .selectOption('import')
  await page.waitForTimeout(150)
  const countrySelect = page.getByLabel('Tambah negara')
  const countryOptionLabels = await countrySelect.locator('option').allTextContents()
  check(
    'Pilihan negara memakai nama negara, bukan kode ISO',
    countryOptionLabels.includes('China') &&
      countryOptionLabels.includes('Indonesia') &&
      !countryOptionLabels.some((label) => label.startsWith('CN ')),
    countryOptionLabels.slice(0, 5).join(' | ')
  )
  await countrySelect.selectOption('CHN')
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

  const localCurrencyState = await page.evaluate(() => {
    const fields = [...document.querySelectorAll('.field-form__field')]
    const currencyField = fields.find((field) => field.textContent?.includes('Mata uang'))
    const rateField = fields.find((field) => field.textContent?.includes('Kurs'))
    return {
      hasCurrencySelect: Boolean(currencyField?.querySelector('select')),
      hasRateInput: Boolean(rateField?.querySelector('input')),
      localNotice: document.body.textContent?.includes(
        'Pembelian lokal otomatis memakai Rupiah (IDR) dengan kurs 1.'
      ),
    }
  })
  check(
    'Pembelian lokal otomatis IDR tanpa input mata uang & kurs',
    !localCurrencyState.hasCurrencySelect &&
      !localCurrencyState.hasRateInput &&
      localCurrencyState.localNotice === true,
    JSON.stringify(localCurrencyState)
  )
  await page
    .locator('.field-form__field', { hasText: 'Tipe pembelian' })
    .locator('select')
    .selectOption('import')
  await page.waitForTimeout(150)
  const currencyVisibility = await page.evaluate(() => {
    const fields = [...document.querySelectorAll('.field-form__field')]
    const currencyField = fields.find((field) => field.textContent?.includes('Mata uang'))
    const rateField = fields.find((field) => field.textContent?.includes('Kurs'))
    const rateInput = rateField?.querySelector('input')
    return {
      currencyValue: currencyField?.querySelector('select')?.value ?? '',
      rateValue: rateInput ? rateInput.value : null,
    }
  })
  check(
    'Pembelian impor menampilkan mata uang dan kurs dengan awal IDR 1',
    currencyVisibility.currencyValue === 'IDR' && currencyVisibility.rateValue === '1',
    JSON.stringify(currencyVisibility)
  )
  await page
    .locator('.field-form__field', { hasText: 'Mata uang' })
    .locator('select')
    .selectOption('USD')
  await page.waitForTimeout(150)
  const rateAfterUsd = await page
    .locator('.field-form__field', { hasText: 'Kurs' })
    .locator('input')
    .inputValue()
  await page
    .locator('.field-form__field', { hasText: 'Mata uang' })
    .locator('select')
    .selectOption('IDR')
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
  await page.getByRole('button', { name: 'Simpan & tambah barang' }).click()
  await page.waitForTimeout(350)
  const qtyFieldError = await page
    .locator('.field-form__field', { hasText: 'Jumlah barang' })
    .locator('.field-form__error')
    .innerText()
    .catch(() => '')
  const itemCountAfterInvalid = (await idbReadAll(page, 'items')).length
  check(
    'Validasi qty menampilkan pesan spesifik per field',
    qtyFieldError.includes('Qty harus bilangan bulat minimal 1.') &&
      itemCountAfterInvalid === itemCountBeforeInvalid,
    JSON.stringify({ error: qtyFieldError, count: itemCountAfterInvalid })
  )

  await page.evaluate(() => {
    window.location.hash = '#/new'
  })
  await page.waitForSelector('.field-screen')
  await page.waitForTimeout(350)
  const visitsBeforeDuplicate = (await idbReadAll(page, 'visits')).length
  await page
    .locator('.field-form__field', { hasText: 'Judul pembelian' })
    .locator('input')
    .fill('Duplikat uji')
  await page.locator('details.field-later summary').first().click()
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'Batch baru' }).click()
  await page.locator('.field-form__field', { hasText: 'Nomor batch' }).locator('input').fill('B-1')
  await page
    .locator('.field-form__field', { hasText: 'Nama supplier / toko' })
    .locator('input')
    .fill('Supplier Uji')
  await page
    .locator('.field-form__field', { hasText: 'Nomor invoice supplier' })
    .locator('input')
    .fill('INV-1')
  if (
    !(await page
      .locator('details.field-later summary')
      .first()
      .evaluate((el) => el.parentElement?.open))
  ) {
    await page.locator('details.field-later summary').first().click()
  }
  await page
    .locator('.field-form__field', { hasText: 'Tanggal invoice' })
    .locator('input')
    .fill('2026-12-16')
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
  await page.waitForFunction(() => window.location.hash.includes('/item/'))
  await page.waitForTimeout(550)
  const visitsAfterDuplicate = await idbReadAll(page, 'visits')
  const duplicateCreated = visitsAfterDuplicate.find((visit) => visit.name === 'Duplikat uji')
  check(
    'Konfirmasi tetap simpan tidak memblokir pembelian yang mirip',
    Boolean(duplicateCreated) && visitsAfterDuplicate.length === visitsBeforeDuplicate + 1,
    `count=${visitsAfterDuplicate.length}`
  )
  if (duplicateCreated) await cleanupVisit(page, duplicateCreated.id)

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
      ),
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
  await page.waitForTimeout(350)
  const corruptBackupBanner = await page
    .locator('.field-banner--error')
    .innerText()
    .catch(() => '')
  const afterCorruptImport = await idbReadAll(page, 'visits')
  check(
    'Import menolak file bukan backup tanpa mengubah data',
    corruptBackupBanner.includes('bukan backup') &&
      afterCorruptImport.length === backupBefore.visits.length,
    corruptBackupBanner.replace(/\n/g, ' | ').slice(0, 200)
  )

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
      restoredPhotos.some((photo) => photo.blob?.__blob === true && photo.blob.size > 0),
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
  check(
    'Transaksi gagal sementara menampilkan Gagal, percobaan, dan jadwal retry',
    failedSyncRowText.includes('Gagal') &&
      failedSyncRowText.includes('Percobaan ke-2') &&
      failedSyncRowText.includes('otomatis dicoba lagi') &&
      visitSyncRequestsAfterFail.length === 1,
    failedSyncRowText.replace(/\n/g, ' | ').slice(0, 220)
  )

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
