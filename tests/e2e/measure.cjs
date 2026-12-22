/*
 * E2E pengukuran dari foto (mode cepat & presisi) di PWA lapangan.
 *
 * Jalankan:
 *   MEASURE_E2E_PASS=... node tests/e2e/measure.cjs
 *
 * Variabel opsional:
 *   MEASURE_E2E_URL   (default instance debug Sumopod)
 *   MEASURE_E2E_USER  (default ci-superadmin)
 *
 * Skrip membuat data hanya di IndexedDB browser uji. Semua request mutasi
 * capture dicegat dan dijawab stub, jadi database server tidak berubah.
 * Screenshot panduan ditulis ke tmp/measure-guide-*.png (tidak di-commit).
 */
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const BASE = process.env.MEASURE_E2E_URL || 'https://purchase-only.103-42-244-197.sslip.io'
const USER = process.env.MEASURE_E2E_USER || 'ci-superadmin'
const PASS = process.env.MEASURE_E2E_PASS

if (!PASS) {
  console.error('MEASURE_E2E_PASS belum diisi. Set password akun uji.')
  process.exit(2)
}

const results = []
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail })
  console.log(`${condition ? 'PASS' : 'FAIL'} ${name}${detail ? ` â€” ${detail}` : ''}`)
}

const CARD = { x: 0.04, y: 0.05714, width: 0.171, height: 0.15429 }
const OBJECT = { x: 0.26, y: 0.2, width: 0.4, height: 0.34286 }
const SQUARE = { x: 0.3, y: 0.2, width: 0.2, height: 0.28571 }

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

async function dragBox(page, from, to) {
  await page.locator('.measure-viewport').scrollIntoViewIfNeeded()
  await page.waitForTimeout(100)
  await pointer(page, 'pointerdown', from.x, from.y)
  await page.waitForTimeout(90)
  await pointer(page, 'pointermove', to.x, to.y)
  await page.waitForTimeout(90)
  await pointer(page, 'pointerup', to.x, to.y)
  await page.waitForTimeout(160)
}

async function tapPoint(page, point) {
  await page.locator('.measure-viewport').scrollIntoViewIfNeeded()
  await page.waitForTimeout(80)
  await pointer(page, 'pointerdown', point.x, point.y)
  await page.waitForTimeout(70)
  await pointer(page, 'pointerup', point.x, point.y)
  await page.waitForTimeout(120)
}

async function drawBox(page, box) {
  await dragBox(page, { x: box.x, y: box.y }, { x: box.x + box.width, y: box.y + box.height })
}

async function openMeasure(page) {
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(
      (item) => item.textContent.trim() === 'Ukur dari foto'
    )
    button?.click()
  })
  await page.waitForSelector('.measure-screen')
  await page.waitForTimeout(500)
}

async function viewportLayout(page) {
  return page.evaluate(() => {
    const viewport = document.querySelector('.measure-viewport')
    if (!viewport) return null
    const rect = viewport.getBoundingClientRect()
    const image = viewport.querySelector('.measure-stage img')
    const imageRect = image ? image.getBoundingClientRect() : null
    return {
      height: Math.round(rect.height),
      width: Math.round(rect.width),
      imageHeight: imageRect ? Math.round(imageRect.height) : 0,
      top: Math.round(rect.top),
      inFirstScreen: rect.top < Number(window.innerHeight) - 60,
    }
  })
}

async function useManualCard(page) {
  const manual = page.getByRole('button', { name: 'Garis kartu manual' })
  await manual.waitFor({ state: 'visible', timeout: 4000 }).catch(() => undefined)
  if (await manual.count()) {
    await manual.click()
    await page.waitForTimeout(250)
  }
}

async function confirmPlacement(page) {
  const box = page.locator('.measure-confirm input[type="checkbox"]')
  if (await box.count()) await box.check()
}

async function closeGuide(page, action = 'Lewati') {
  const guide = page.locator('.measure-guide')
  if (await guide.count()) {
    await guide.getByRole('button', { name: action }).click()
    await page.waitForTimeout(300)
  }
}

async function seed(page, ownerId, visitId) {
  return page.evaluate(
    async ({ ownerId, visitId, card, object, square }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('purchase-field-v1')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })

      const now = Date.now()
      const visit = {
        id: visitId,
        ownerId,
        name: 'E2E ukur otomatis',
        supplierId: null,
        supplierName: 'Toko E2E',
        supplierCity: null,
        supplierAddress: null,
        supplierPhone: null,
        purchaseBatchId: null,
        batchNumber: 'E2E-1',
        purchaseType: 'local',
        countries: [],
        departureDate: null,
        targetCbm: null,
        supplierInvoiceNumber: null,
        invoiceDate: null,
        dueDate: null,
        currency: 'IDR',
        exchangeRate: null,
        warehouseId: null,
        warehouseName: null,
        divisionId: null,
        divisionName: null,
        notes: null,
        status: 'draft',
        version: 0,
        dirty: false,
        syncState: 'local',
        updatedAt: now,
      }

      const makeItem = (name) => ({
        id: crypto.randomUUID(),
        ownerId,
        visitId,
        name,
        code: null,
        productId: null,
        productRef: null,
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
        lengthMm: null,
        widthMm: null,
        heightMm: null,
        diameterMm: null,
        targetWarehouseId: null,
        targetDivisionId: null,
        version: 0,
        dirty: true,
        syncState: 'pending',
        updatedAt: now,
      })

      const canvas = document.createElement('canvas')
      canvas.width = 1000
      canvas.height = 700
      const context = canvas.getContext('2d')
      context.fillStyle = '#f2f2ee'
      context.fillRect(0, 0, 1000, 700)
      context.fillStyle = '#111'
      context.fillRect(40, 40, 171, 108)
      context.fillStyle = '#fff'
      context.fillRect(45, 45, 161, 98)
      context.fillStyle = '#111'
      context.fillRect(260, 140, 400, 240)
      context.fillStyle = '#f8c14e'
      context.fillRect(270, 150, 380, 220)

      const blob = await new Promise((resolve) =>
        canvas.toBlob((value) => resolve(value), 'image/png')
      )
      const bytes = await blob.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      const sha256 = [...new Uint8Array(digest)]
        .map((value) => value.toString(16).padStart(2, '0'))
        .join('')

      const items = {
        box: makeItem('Barang kotak E2E'),
        cylinder: makeItem('Barang tabung E2E'),
        sphere: makeItem('Barang bola E2E'),
      }

      const encode = (item, side) => ({
        id: crypto.randomUUID(),
        ownerId,
        itemId: item.id,
        side,
        targetKind: 'item',
        targetName: null,
        path: '',
        sha256,
        blob,
        width: 1000,
        height: 700,
        size: blob.size,
        capturedAt: new Date().toISOString(),
        version: 0,
        dirty: true,
        syncState: 'pending',
        updatedAt: now,
      })
      const photos = [
        encode(items.box, 'top'),
        encode(items.box, 'front'),
        encode(items.cylinder, 'top'),
        encode(items.cylinder, 'front'),
        encode(items.sphere, 'front'),
      ]

      const stores = ['visits', 'items', 'photos']
      await new Promise((resolve, reject) => {
        const tx = db.transaction(stores, 'readwrite')
        tx.objectStore('visits').put(visit)
        for (const item of Object.values(items)) tx.objectStore('items').put(item)
        for (const photo of photos) tx.objectStore('photos').put(photo)
        tx.oncomplete = () => resolve(true)
        tx.onerror = () => reject(tx.error)
      })

      db.close()
      return {
        visitId,
        items: { box: items.box.id, cylinder: items.cylinder.id, sphere: items.sphere.id },
        photoIds: photos.map((photo) => photo.id),
        card,
        object,
        square,
      }
    },
    { ownerId, visitId, card: CARD, object: OBJECT, square: SQUARE }
  )
}

async function main() {
  const tmpDir = path.resolve('tmp')
  fs.mkdirSync(tmpDir, { recursive: true })

  const browser = await chromium.launch(
    process.env.MEASURE_E2E_CHROME ? { executablePath: process.env.MEASURE_E2E_CHROME } : {}
  )
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  page.on('dialog', (dialog) => dialog.accept())

  const consoleErrors = []
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))

  const captureCalls = []
  await page.route('**/api/purchasing/capture/**', async (route) => {
    const request = route.request()
    if (request.method() === 'GET') return route.continue()
    captureCalls.push(request.url())
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'stub',
        version: 1,
        path: 'stub/photo.png',
        sha256: 'stub',
        status: 'ok',
      }),
    })
  })

  // Login
  await page.goto(`${BASE}/login`)
  await page.locator('input').nth(0).fill(USER)
  await page.locator('input').nth(1).fill(PASS)
  await page.getByRole('button', { name: 'Masuk' }).click()
  await page.waitForURL('**/dashboard', { timeout: 20000 })

  await page.goto(`${BASE}/purchasing/offline`)
  await page.waitForSelector('.field-app')
  await page.waitForTimeout(2500)

  const ownerId = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction('meta', 'readonly')
      const request = tx.objectStore('meta').get('user')
      request.onsuccess = () => resolve(request.result?.value)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return value?.id
  })

  if (!ownerId) {
    check('Sesi user tersedia di IndexedDB', false)
    await browser.close()
    process.exit(1)
  }

  const visitId = crypto.randomUUID()
  const seeded = await seed(page, ownerId, visitId)

  async function openItem(itemId) {
    await page.evaluate((hash) => {
      window.location.hash = hash
    }, `#/visit/${visitId}/item/${itemId}`)
    await page.waitForTimeout(700)
    await page.reload()
    await page.waitForSelector('.field-app')
    await page.waitForTimeout(900)
    await page.evaluate(() => {
      const details = document.querySelector('details.field-later')
      if (details && !details.open) details.querySelector('summary')?.click()
    })
    await page.waitForTimeout(250)
  }

  // Bagian foto: tanda wajib / opsional dan bentuk
  await openItem(seeded.items.box)
  const photoRequirementHead = await page.locator('.field-photo-requirement-head').innerText()
  const photoBadges = await page.locator('.field-photo-required').allTextContents()
  const photoShapeValue = await page.locator('.photo-shape-row select').inputValue()
  const photoTileLabels = await page.locator('.field-photo-tile__body strong').allTextContents()
  check(
    'Bagian foto menjelaskan bahwa semua sisi bersifat opsional',
    photoRequirementHead.includes('Foto opsional') &&
      photoRequirementHead.includes('Tidak ada sisi foto yang wajib') &&
      photoBadges.length === 0,
    `${photoRequirementHead} | ${photoBadges.join(', ')}`
  )
  check(
    'Patokan wajib tampil berdekatan di awal',
    photoTileLabels[0] === 'Atas' && photoTileLabels[1] === 'Depan',
    photoTileLabels.join(', ')
  )
  check('Bentuk barang di bagian foto tersimpan', photoShapeValue === 'box', photoShapeValue)

  // Panduan bisa dibuka lewat tombol ? tanpa menghalangi alur pertama
  await openMeasure(page)
  const guideAutoCount = await page.locator('.measure-guide').count()
  check('Panduan tidak menghalangi alur saat pertama membuka ukur', guideAutoCount === 0)
  await page.locator('.measure-help').click()
  await page.waitForTimeout(300)
  const guideVisible = await page.locator('.measure-guide').isVisible()
  check('Tombol ? membuka panduan singkat', guideVisible)

  if (guideVisible) {
    for (let index = 0; index < 4; index++) {
      await page.locator('.measure-guide__dot').nth(index).click()
      await page.waitForTimeout(250)
      await page.locator('.measure-guide').screenshot({
        path: path.join(tmpDir, `measure-guide-${index + 1}.png`),
      })
    }
    await closeGuide(page)
  }

  await page.reload()
  await page.waitForSelector('.field-app')
  await page.waitForTimeout(700)
  await openMeasure(page)
  check(
    'Panduan tetap tidak muncul otomatis setelah reload',
    (await page.locator('.measure-guide').count()) === 0
  )

  await page.locator('.measure-help').click()
  await page.waitForTimeout(300)
  check('Tombol ? membuka ulang panduan', await page.locator('.measure-guide').isVisible())
  await closeGuide(page)

  const layout = await viewportLayout(page)
  check(
    'Foto terlihat di layar ukur (tinggi > 100 px)',
    Boolean(layout && layout.height > 100 && layout.imageHeight > 100),
    JSON.stringify(layout)
  )
  check(
    'Foto terlihat tanpa scroll di layar 390x844',
    Boolean(layout && layout.inFirstScreen),
    layout ? `top=${layout.top}` : 'no layout'
  )

  const viewToggle = await page.getByRole('button', { name: 'Sisi depan' }).count()
  check('Toggle sisi depan/samping sudah tidak ada', viewToggle === 0)

  const thumbs = await page.locator('.measure-photo').allTextContents()
  check(
    'Thumbnail menampilkan sisi dan target Barang',
    thumbs.some((text) => text.includes('Atas')) &&
      thumbs.some((text) => text.includes('Depan')) &&
      thumbs.every((text) => text.includes('Barang')),
    thumbs.join(' | ')
  )

  const targetTabs = await page.locator('.measure-target-row button').allTextContents()
  check(
    'Tab target Barang, Kemasan, Bagian set tersedia',
    targetTabs.some((text) => text.includes('Barang')) &&
      targetTabs.some((text) => text.includes('Kemasan')) &&
      targetTabs.some((text) => text.includes('Bagian set')),
    targetTabs.join(' | ')
  )
  check(
    'Status foto sesuai bentuk muncul',
    (await page.locator('.measure-photo-requirement').innerText()).includes('Foto sesuai bentuk')
  )
  check(
    'Peringatan kartu dan barang sebidang tampil',
    (await page.locator('.measure-plane-warning').innerText()).includes('sama jauh dari kamera')
  )

  async function measureFieldValues() {
    return page
      .locator('.measure-field')
      .evaluateAll((fields) =>
        Object.fromEntries(
          fields.map((field) => [
            field.querySelector('span')?.textContent?.trim() ?? '',
            Number(field.querySelector('input')?.value),
          ])
        )
      )
  }

  async function selectPhoto(side) {
    await page.locator('.measure-photo', { hasText: side }).first().click()
    await page.waitForTimeout(250)
  }

  async function drawLine(from, to) {
    await dragBox(page, from, to)
  }

  // Deteksi kartu offline: foto sintetis punya kartu jelas sehingga sudut
  // terdeteksi otomatis dan pengguna dapat langsung menggambar garis barang.
  await page.waitForTimeout(400)
  const detectedNote = page.locator('.measure-detection-note.is-found')
  if (await detectedNote.count()) {
    check(
      'Deteksi kartu offline menemukan kartu jelas',
      (await detectedNote.innerText()).includes('Kartu terdeteksi otomatis')
    )
    check(
      'Garis kartu manual tetap tersedia sebagai fallback',
      (await page.getByRole('button', { name: 'Garis kartu manual' }).count()) > 0
    )
  } else {
    const noteText = (await page.locator('.measure-detection-note').allTextContents()).join(' ')
    const hintText = await page.locator('.measure-hint').innerText()
    check(
      'Deteksi kartu offline menolak kandidat ambigu dan kembali ke garis manual',
      noteText.includes('tidak terdeteksi') && hintText.includes('Tarik garis pada sisi kartu'),
      `${noteText} | ${hintText}`
    )
  }
  // Mode garis manual: garis kartu harus diberi tahu sisi panjang/pendek
  await selectPhoto('Atas')
  await useManualCard(page)
  const expectedLengthMm = Math.round(((0.542857 - 0.2) / CARD.height) * 53.98 * 10) / 10
  const expectedLengthCm = expectedLengthMm / 10
  await drawLine(
    { x: CARD.x + CARD.width / 2, y: CARD.y },
    { x: CARD.x + CARD.width / 2, y: CARD.y + CARD.height }
  )
  check(
    'Pilihan sisi kartu (panjang/pendek) tersedia',
    (await page.locator('.measure-ref-side button').count()) === 2
  )
  await page.getByRole('button', { name: /Sisi pendek/ }).click()
  await page.waitForTimeout(150)
  await confirmPlacement(page)
  await page.waitForTimeout(300)
  check(
    'Garis kartu selesai otomatis lanjut ke garis barang',
    (await page.locator('.measure-hint').innerText()).includes('Tarik garis dari ujung ke ujung') &&
      (await page.getByRole('button', { name: 'Lihat hasil' }).count()) === 1
  )
  await drawLine({ x: 0.4, y: 0.2 }, { x: 0.4, y: 0.542857 })
  await confirmPlacement(page)
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)

  let values = await measureFieldValues()
  check(
    'Mode garis: panjang sesuai rasio sisi pendek kartu',
    Math.abs(values['Panjang (cm)'] - expectedLengthCm) <= 0.2,
    `${values['Panjang (cm)']} vs ${expectedLengthCm}`
  )
  check(
    'Hasil garis ditandai Estimasi',
    (await page.locator('.measure-result__meta').innerText()).includes('Estimasi')
  )

  await page.getByRole('button', { name: 'Terapkan ke barang' }).click()
  await page.waitForTimeout(700)
  const quickBadges = await page.locator('.measure-badge').allTextContents()
  check(
    'Badge Dari foto muncul setelah terapkan',
    quickBadges.some((text) => text.includes('Dari foto')),
    quickBadges.join(', ')
  )

  // Koreksi manual
  const panjangField = page.locator('.field-form__field', { hasText: 'Panjang' }).locator('input')
  await panjangField.fill('21')
  await page.waitForTimeout(1200)
  const corrected = await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('measurements', 'readonly')
      const request = tx.objectStore('measurements').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    db.close()
    const length = rows.find((row) => row.kind === 'length')
    return {
      measured: length?.measuredMm,
      corrected: length?.correctedMm,
      version: length?.version,
    }
  })
  check(
    'Edit manual menyimpan correctedMm tanpa mengubah measuredMm',
    corrected.corrected === 210 && Math.abs(corrected.measured - expectedLengthMm) <= 0.2,
    JSON.stringify(corrected)
  )

  // Precise mode (tanpa apply)
  await openMeasure(page)
  await closeGuide(page)
  await selectPhoto('Depan')
  await page.getByRole('button', { name: 'Foto miring? Pakai mode presisi' }).click()
  await page.waitForTimeout(300)

  for (const corner of [
    [CARD.x, CARD.y],
    [CARD.x + CARD.width, CARD.y],
    [CARD.x + CARD.width, CARD.y + CARD.height],
    [CARD.x, CARD.y + CARD.height],
  ]) {
    await tapPoint(page, { x: corner[0], y: corner[1] })
  }
  await confirmPlacement(page)
  await page.getByRole('button', { name: 'Lanjut ke barang' }).click()
  await page.waitForTimeout(300)
  await drawBox(page, OBJECT)
  await confirmPlacement(page)
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  values = await measureFieldValues()
  check(
    'Precise mode: panjang 200 +-1%',
    Math.abs(values['Panjang (cm)'] - 20) <= 0.2,
    String(values['Panjang (cm)'])
  )
  check(
    'Precise mode: tinggi 120 +-1%',
    Math.abs(values['Tinggi (cm)'] - 12) <= 0.12,
    String(values['Tinggi (cm)'])
  )
  await page.locator('.measure-screen .field-back').click()
  await page.waitForTimeout(400)

  // Hapus foto acuan -> measurement yang memakai foto itu stale
  await page
    .locator('.field-photo-tile', { hasText: 'Atas' })
    .getByRole('button', { name: 'Hapus foto Atas' })
    .click()
  await page.locator('.field-confirm-dialog .field-button--danger').click()
  await page.waitForTimeout(1000)

  const staleCount = await page.evaluate(async (itemId) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('purchase-field-v1')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const rows = await new Promise((resolve, reject) => {
      const tx = db.transaction('measurements', 'readonly')
      const request = tx.objectStore('measurements').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    db.close()
    return rows.filter((row) => row.itemId === itemId && row.stale).length
  }, seeded.items.box)
  check('Hapus foto menandai measurement stale', staleCount > 0, String(staleCount))

  // Tabung: hanya diameter + tinggi
  await openItem(seeded.items.cylinder)
  await openMeasure(page)
  await closeGuide(page)
  await page.getByRole('button', { name: 'Tabung' }).click()
  await selectPhoto('Atas')
  await useManualCard(page)
  await drawLine({ x: CARD.x, y: CARD.y + 0.022 }, { x: CARD.x + CARD.width, y: CARD.y + 0.022 })
  await page.getByRole('button', { name: /Sisi pendek/ }).click()
  await confirmPlacement(page)
  await page.waitForTimeout(200)
  await drawLine({ x: 0.26, y: 0.25 }, { x: 0.66, y: 0.25 })
  await confirmPlacement(page)
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  const cylinderFields = await page.locator('.measure-field').allTextContents()
  check(
    'Tabung hanya menampilkan diameter dan tinggi',
    cylinderFields.length === 2 &&
      cylinderFields.some((text) => text.includes('Diameter')) &&
      cylinderFields.some((text) => text.includes('Tinggi')),
    cylinderFields.join(' | ')
  )
  await page.getByRole('button', { name: 'Terapkan ke barang' }).click()
  await page.waitForTimeout(600)

  // Bola: hanya diameter
  await openItem(seeded.items.sphere)
  await page.locator('.photo-shape-row select').selectOption('sphere')
  await page.waitForTimeout(300)
  await openMeasure(page)
  await closeGuide(page)
  await page.getByRole('button', { name: 'Bola' }).click()
  await selectPhoto('Depan')
  await useManualCard(page)
  await drawLine({ x: CARD.x, y: CARD.y + 0.022 }, { x: CARD.x + CARD.width, y: CARD.y + 0.022 })
  await page.getByRole('button', { name: /Sisi pendek/ }).click()
  await confirmPlacement(page)
  await page.waitForTimeout(200)
  await drawLine(
    { x: SQUARE.x, y: SQUARE.y + 0.04 },
    { x: SQUARE.x + SQUARE.width, y: SQUARE.y + 0.04 }
  )
  await confirmPlacement(page)
  await page.getByRole('button', { name: 'Lihat hasil' }).click()
  await page.waitForTimeout(500)
  const sphereFields = await page.locator('.measure-field').allTextContents()
  check(
    'Bola hanya menampilkan diameter',
    sphereFields.length === 1 && sphereFields[0].includes('Diameter'),
    sphereFields.join(' | ')
  )
  await page.getByRole('button', { name: 'Terapkan ke barang' }).click()
  await page.waitForTimeout(600)
  // Sync berulang dengan network dicegat
  await page.evaluate(() => {
    window.location.hash = '#/sync'
  })
  await page.waitForTimeout(800)
  const syncButton = page.getByRole('button', { name: 'Kirim sekarang' })
  if ((await syncButton.count()) > 0 && !(await syncButton.isDisabled())) {
    await syncButton.click()
    await page.waitForTimeout(3500)
  }
  const firstCalls = captureCalls.filter((url) => url.includes('/measurements/')).length
  const uniqueCalls = new Set(captureCalls.filter((url) => url.includes('/measurements/'))).size
  check(
    'Sync mengirim tiap measurement sekali',
    firstCalls === uniqueCalls,
    `${firstCalls}/${uniqueCalls}`
  )
  check('Ada measurement yang disinkronkan', firstCalls >= 2, String(firstCalls))

  await page.evaluate(() => {
    window.location.hash = '#/'
  })
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    window.location.hash = '#/sync'
  })
  await page.waitForTimeout(600)
  const secondSync = page.getByRole('button', { name: 'Kirim sekarang' })
  if ((await secondSync.count()) > 0 && !(await secondSync.isDisabled())) {
    await secondSync.click()
    await page.waitForTimeout(2000)
  }
  const secondCalls = captureCalls.filter((url) => url.includes('/measurements/')).length
  check('Sync ulang tidak menggandakan measurement', secondCalls === firstCalls, `${secondCalls}`)

  check(
    'Tidak ada error console',
    consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' | ')
  )
  consoleErrors.length = 0

  // Offline: panduan tetap bisa dibuka dari shell cache (hanya build produksi)
  const offlineEnabled = process.env.MEASURE_E2E_OFFLINE !== '0'
  if (offlineEnabled) {
    await page.evaluate((hash) => {
      window.location.hash = hash
    }, `#/visit/${visitId}/item/${seeded.items.cylinder}`)
    await page.waitForTimeout(600)
    await context.setOffline(true)
    await page.reload()
    await page.waitForSelector('.field-app', { timeout: 20000 })
    await page.waitForTimeout(800)
    await openMeasure(page).catch(() => undefined)
    const offlineScreen = await page.locator('.measure-screen').count()
    if (offlineScreen) {
      await page.locator('.measure-help').click()
      await page.waitForTimeout(300)
      check('Panduan bisa dibuka saat offline', await page.locator('.measure-guide').isVisible())
      await closeGuide(page)
    } else {
      check('Layar ukur terbuka saat offline', false)
    }
    await context.setOffline(false)
  }

  // Overflow horizontal 360/390
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const measureOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1
    )
    check(`Tanpa overflow horizontal measure @${width}px`, measureOverflow)
    if (await page.locator('.measure-guide').count()) {
      const guideOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      )
      check(`Tanpa overflow horizontal panduan @${width}px`, guideOverflow)
    }
  }

  check(
    'Tidak ada error console saat offline',
    consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' | ')
  )

  await browser.close()

  const failed = results.filter((result) => !result.ok)
  console.log(`\n${results.length - failed.length}/${results.length} checks lulus`)
  if (failed.length) process.exit(1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
