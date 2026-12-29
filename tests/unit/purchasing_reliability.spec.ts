import { test } from '@japa/runner'
import {
  batchDisplayDetails,
  switchBatchMode,
  visitBatchFields,
} from '../../shared/purchase_batch_selection.js'
import {
  firstValidationMessage,
  parseCountryCodes,
  parseDecimal,
  validateItemForm,
  validateVisitForm,
} from '../../shared/purchase_validation.js'
import { findDuplicateVisits, normalizeDuplicateText } from '../../shared/purchase_duplicate.js'
import { backoffDelayMs, classifySyncFailure, isAutoRetryable } from '../../shared/sync_retry.js'
import {
  filterSearchableVisits,
  normalizeSearch,
  visitDateKey,
  type SearchableVisit,
} from '../../shared/visit_search.js'
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  base64ToBytes,
  bytesToBase64,
  createBackupEnvelope,
  isBase64,
  validateBackup,
} from '../../shared/backup_format.js'

const baseVisit = {
  name: 'Belanja lampu',
  batchMode: 'existing' as const,
  batchId: 'batch-1',
  batchNumber: '',
  purchaseType: 'local' as const,
  countries: '',
  supplierMode: 'existing' as const,
  supplierId: 'supplier-1',
  supplierName: '',
  targetCbm: '',
  currency: 'IDR',
  exchangeRate: '1',
  warehouseId: 'wh-1',
  divisionId: 'div-1',
  departureDate: '',
  invoiceDate: '',
  dueDate: '',
}

const baseVisitOptions = { hasWarehouseOptions: true, hasDivisionOptions: true }

test.group('Purchase validation', () => {
  test('requires currency and exchange rate only for import purchases', ({ assert }) => {
    const local = validateVisitForm(
      { ...baseVisit, currency: '', exchangeRate: '' },
      baseVisitOptions
    )
    assert.deepEqual(local, [])

    const missingRate = validateVisitForm(
      { ...baseVisit, purchaseType: 'import', countries: 'CHN', exchangeRate: '' },
      baseVisitOptions
    )
    assert.deepEqual(
      missingRate.map((issue) => issue.field),
      ['exchangeRate']
    )
    assert.equal(missingRate[0].message, 'Kurs wajib diisi.')

    const missingCurrency = validateVisitForm(
      {
        ...baseVisit,
        purchaseType: 'import',
        countries: 'CHN',
        currency: '  ',
        exchangeRate: '1',
      },
      baseVisitOptions
    )
    assert.deepEqual(
      missingCurrency.map((issue) => issue.field),
      ['currency']
    )
  })

  test('accepts a complete visit form', ({ assert }) => {
    assert.deepEqual(validateVisitForm(baseVisit, baseVisitOptions), [])
  })

  test('supports no batch, existing batch, and new batch modes', ({ assert }) => {
    assert.deepEqual(
      validateVisitForm(
        { ...baseVisit, batchMode: 'none', batchId: '', batchNumber: '' },
        baseVisitOptions
      ),
      []
    )

    const missingExistingBatch = validateVisitForm(
      { ...baseVisit, batchMode: 'existing', batchId: '', batchNumber: '' },
      baseVisitOptions
    )
    assert.deepEqual(missingExistingBatch, [{ field: 'batchId', message: 'Pilih batch.' }])

    const missingNewBatch = validateVisitForm(
      { ...baseVisit, batchMode: 'new', batchId: '', batchNumber: '' },
      baseVisitOptions
    )
    assert.deepEqual(missingNewBatch, [{ field: 'batchNumber', message: 'Isi nomor batch baru.' }])
  })

  test('serializes the selected batch mode for a local visit', ({ assert }) => {
    assert.deepEqual(visitBatchFields({ mode: 'none', batchId: '', batchNumber: '' }), {
      purchaseBatchId: null,
      batchNumber: null,
    })
    assert.deepEqual(
      visitBatchFields({ mode: 'existing', batchId: 'batch-1', batchNumber: 'B-1' }),
      {
        purchaseBatchId: 'batch-1',
        batchNumber: null,
      }
    )
    assert.deepEqual(visitBatchFields({ mode: 'new', batchId: '', batchNumber: 'B-NEW' }), {
      purchaseBatchId: null,
      batchNumber: 'B-NEW',
    })
  })

  test('preserves a new batch number while switching batch modes', ({ assert }) => {
    const existing = switchBatchMode({ mode: 'new', batchId: '', batchNumber: 'B-NEW' }, 'existing')
    assert.deepEqual(existing, { mode: 'existing', batchId: '', batchNumber: 'B-NEW' })

    assert.deepEqual(switchBatchMode(existing, 'new'), {
      mode: 'new',
      batchId: '',
      batchNumber: 'B-NEW',
    })
    assert.deepEqual(switchBatchMode(existing, 'none'), {
      mode: 'none',
      batchId: '',
      batchNumber: '',
    })
  })

  test('normalizes batch metadata for the form summary and header', ({ assert }) => {
    assert.deepEqual(
      batchDisplayDetails({
        purchaseType: 'import',
        countries: ['CHN', 'VNM'],
        departureDate: '2026-12-18T00:00:00.000Z',
      }),
      {
        purchaseType: 'Impor',
        countries: 'CHN, VNM',
        departureDate: '2026-12-18',
      }
    )
  })

  test('reports specific fields for missing and invalid visit values', ({ assert }) => {
    const issues = validateVisitForm(
      {
        ...baseVisit,
        purchaseType: 'import',
        countries: 'CHN',
        name: '  ',
        batchId: '',
        supplierId: '',
        targetCbm: '-1',
        exchangeRate: 'abc',
        currency: 'USD',
      },
      baseVisitOptions
    )
    assert.deepEqual(
      issues.map((issue) => issue.field),
      ['name', 'batchId', 'supplierId', 'targetCbm', 'exchangeRate']
    )
    assert.equal(
      issues.find((issue) => issue.field === 'exchangeRate')?.message,
      'Kurs harus angka lebih dari 0.'
    )
  })

  test('requires import country codes and validates optional dates', ({ assert }) => {
    const issues = validateVisitForm(
      {
        ...baseVisit,
        purchaseType: 'import',
        countries: 'ID, XX, 123',
        departureDate: '16-12-2026',
      },
      baseVisitOptions
    )
    assert.deepEqual(
      issues.map((issue) => issue.field),
      ['countries', 'departureDate']
    )
    assert.deepEqual(parseCountryCodes('CHN, VNM THA cHn'), ['CHN', 'VNM', 'THA'])
  })

  test('parses decimal commas and returns null for invalid numbers', ({ assert }) => {
    assert.equal(parseDecimal('12,5'), 12.5)
    assert.equal(parseDecimal(''), null)
    assert.equal(parseDecimal('abc'), null)
    assert.equal(parseDecimal('0'), 0)
  })

  test('validates item qty, price, dimensions, and variant', ({ assert }) => {
    const issues = validateItemForm(
      {
        productMode: 'new',
        productId: '',
        name: 'Lampu',
        variantName: '',
        variantCode: 'VAR-1',
        qty: '1,5',
        pricePerUnit: '-5',
        targetWarehouseId: '',
        targetDivisionId: '',
        lengthMm: '0',
        widthMm: 'abc',
        heightMm: '',
        diameterMm: '',
      },
      baseVisitOptions
    )
    assert.deepEqual(
      issues.map((issue) => issue.field),
      [
        'variantName',
        'qty',
        'pricePerUnit',
        'targetWarehouseId',
        'targetDivisionId',
        'lengthMm',
        'widthMm',
      ]
    )
    assert.equal(firstValidationMessage([]), null)
    assert.equal(firstValidationMessage(issues), issues[0].message)
  })
})

test.group('Duplicate detection', () => {
  test('normalizes text for comparisons', ({ assert }) => {
    assert.equal(normalizeDuplicateText('  Toko  ABC  '), 'toko abc')
  })

  test('flags same supplier and invoice as the strongest match', ({ assert }) => {
    const matches = findDuplicateVisits(
      {
        supplierId: 's1',
        supplierName: 'Toko A',
        supplierInvoiceNumber: ' INV-001 ',
        invoiceDate: '2026-12-16',
        items: [],
      },
      [
        {
          id: 'v1',
          name: 'Lama',
          supplierId: 's1',
          supplierName: 'Toko A',
          supplierInvoiceNumber: 'inv-001',
          invoiceDate: '2026-12-15',
        },
        {
          id: 'v2',
          name: 'Kemarin',
          supplierId: 's1',
          supplierName: 'Toko A',
          supplierInvoiceNumber: 'INV-002',
          invoiceDate: '2026-12-16',
        },
      ]
    )
    assert.equal(matches[0].visit.id, 'v1')
    assert.isTrue(matches[0].reasons.some((reason) => reason.includes('Nomor invoice')))
    assert.isTrue(matches.some((match) => match.visit.id === 'v2'))
  })

  test('uses items and excludes the same visit', ({ assert }) => {
    const matches = findDuplicateVisits(
      {
        supplierId: 's1',
        supplierInvoiceNumber: 'INV-9',
        items: [{ name: 'Lampu LED', variantName: 'Merah' }],
      },
      [
        {
          id: 'self',
          supplierId: 's1',
          supplierInvoiceNumber: 'INV-9',
          items: [{ name: 'Lampu LED', variantName: 'Merah' }],
        },
        {
          id: 'other',
          supplierName: 'Toko A',
          supplierId: 's1',
          supplierInvoiceNumber: 'INV-10',
          items: [{ name: ' lampu led ', variantName: 'merah' }],
        },
      ],
      { excludeId: 'self' }
    )
    assert.equal(matches.length, 1)
    assert.equal(matches[0].visit.id, 'other')
    assert.isTrue(matches[0].reasons.some((reason) => reason.includes('Item mirip')))
  })
})

test.group('Sync retry rules', () => {
  test('grows backoff with attempts and caps it', ({ assert }) => {
    assert.equal(backoffDelayMs(1, 0.5), 15_000)
    assert.equal(backoffDelayMs(2, 0.5), 30_000)
    assert.equal(backoffDelayMs(99, 0.5), 300_000)
    assert.isTrue(backoffDelayMs(1, 1) > backoffDelayMs(1, 0))
  })

  test('classifies failures and only auto-retries transient ones', ({ assert }) => {
    assert.equal(classifySyncFailure({ status: 500 }), 'transient')
    assert.equal(classifySyncFailure({ status: 429 }), 'transient')
    assert.equal(classifySyncFailure(new TypeError('Failed to fetch')), 'transient')
    assert.equal(classifySyncFailure({ status: 409 }), 'conflict')
    assert.equal(classifySyncFailure({ status: 401 }), 'auth')
    assert.equal(classifySyncFailure({ status: 422 }), 'permanent')
    assert.isTrue(isAutoRetryable('transient'))
    assert.isFalse(isAutoRetryable('conflict'))
    assert.isFalse(isAutoRetryable('permanent'))
    assert.isFalse(isAutoRetryable('auth'))
  })
})

test.group('Visit search and filters', () => {
  const visits: SearchableVisit[] = [
    {
      id: 'a',
      name: 'Lampu pasar',
      supplierName: 'Toko Terang',
      supplierInvoiceNumber: 'INV-10',
      batchNumber: 'B-1',
      notes: 'frut',
      itemSearch: 'Lampu LED Merah',
      invoiceDate: '2026-12-16',
      updatedAt: new Date(2026, 11, 16, 9).getTime(),
      syncStatus: 'pending',
    },
    {
      id: 'b',
      name: 'Kabel listrik',
      supplierName: 'CV Jaya',
      supplierInvoiceNumber: 'INV-20',
      batchNumber: 'B-2',
      notes: null,
      itemSearch: 'Kabel NYA 2.5',
      invoiceDate: '2026-12-10',
      updatedAt: new Date(2026, 11, 10, 9).getTime(),
      syncStatus: 'sent',
    },
    {
      id: 'c',
      name: 'Sekrup baru',
      supplierName: 'Toko Terang',
      supplierInvoiceNumber: 'INV-30',
      batchNumber: 'B-1',
      notes: null,
      itemSearch: 'Sekrup kayu',
      invoiceDate: null,
      updatedAt: new Date(2026, 11, 18, 9).getTime(),
      syncStatus: 'failed',
    },
  ]

  test('searches supplier, item, document number, and notes offline', ({ assert }) => {
    assert.equal(normalizeSearch('  Toko   TERANG '), 'toko terang')
    assert.deepEqual(
      filterSearchableVisits(visits, { query: 'terang' }).map((v) => v.id),
      ['a', 'c']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, { query: 'LED merah' }).map((v) => v.id),
      ['a']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, { query: 'inv-20' }).map((v) => v.id),
      ['b']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, { query: 'frut' }).map((v) => v.id),
      ['a']
    )
  })

  test('filters by sync status and date range', ({ assert }) => {
    assert.equal(visitDateKey(visits[2]), '2026-12-18')
    assert.deepEqual(
      filterSearchableVisits(visits, { status: 'unsent' }).map((v) => v.id),
      ['a', 'c']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, { status: 'sent' }).map((v) => v.id),
      ['b']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, { status: 'failed' }).map((v) => v.id),
      ['c']
    )
    assert.deepEqual(
      filterSearchableVisits(visits, {
        status: 'all',
        dateFrom: '2026-12-11',
        dateTo: '2026-12-31',
      }).map((v) => v.id),
      ['a', 'c']
    )
  })
})

test.group('Backup format', () => {
  const sampleData = {
    visits: [{ id: 'v1', name: 'Lampu' }],
    items: [{ id: 'i1', visitId: 'v1', name: 'Lampu LED' }],
    photos: [
      {
        id: 'p1',
        itemId: 'i1',
        side: 'top',
        blobMime: 'image/png',
        blobBase64: bytesToBase64(new Uint8Array([1, 2, 3, 255])),
      },
    ],
    measurements: [{ id: 'm1', itemId: 'i1', kind: 'length' }],
    masters: [{ id: 'supplier:s1', kind: 'supplier', name: 'Toko' }],
    meta: [{ key: 'measureShape:i1', value: 'box' }],
  }

  test('round-trips base64 and builds a versioned envelope', ({ assert }) => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255])
    const encoded = bytesToBase64(bytes)
    assert.isTrue(isBase64(encoded))
    assert.deepEqual([...base64ToBytes(encoded)], [...bytes])
    assert.isFalse(isBase64('not base64!!'))

    const backup = createBackupEnvelope(sampleData, { exportedAt: '2026-12-19T10:00:00.000Z' })
    assert.equal(backup.format, BACKUP_FORMAT)
    assert.equal(backup.version, BACKUP_VERSION)
    assert.equal(backup.summary.visits, 1)
    assert.equal(backup.summary.photos, 1)
    assert.equal(backup.summary.totalBytes, 4)

    const parsed = validateBackup(JSON.parse(JSON.stringify(backup)))
    assert.isTrue(parsed.ok)
    if (parsed.ok) {
      assert.equal(parsed.backup.data.visits.length, 1)
      assert.equal(parsed.backup.data.photos[0].blobBase64, sampleData.photos[0].blobBase64)
    }
  })

  test('rejects corrupt files and unsupported versions', ({ assert }) => {
    const backup = createBackupEnvelope(sampleData)
    const wrongFormat = validateBackup({ ...backup, format: 'other-app' })
    assert.isFalse(wrongFormat.ok)
    if (!wrongFormat.ok) assert.include(wrongFormat.error, 'bukan backup')

    const wrongVersion = validateBackup({ ...backup, version: 99 })
    assert.isFalse(wrongVersion.ok)
    if (!wrongVersion.ok) assert.include(wrongVersion.error, 'Versi backup 99')

    const badArray = validateBackup({ ...backup, data: { ...backup.data, visits: 'oops' } })
    assert.isFalse(badArray.ok)

    const badPhoto = validateBackup({
      ...backup,
      data: {
        ...backup.data,
        photos: [{ id: 'p1', itemId: 'i1', side: 'top', blobBase64: '***' }],
      },
    })
    assert.isFalse(badPhoto.ok)
    if (!badPhoto.ok) assert.include(badPhoto.error, 'Foto p1')

    const missingId = validateBackup({
      ...backup,
      data: { ...backup.data, visits: [{ name: 'tanpa id' }] },
    })
    assert.isFalse(missingId.ok)

    assert.isFalse(validateBackup(null).ok)
    assert.isFalse(validateBackup('text').ok)
  })
})
