import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import {
  formatMarkingCode,
  markingCodePurchaseDate,
  sanitizePurchaseBatch,
} from '#services/marking_code_service'

test.group('Marking code formatting', () => {
  test('sanitises slashes and surrounding spaces from the batch', ({ assert }) => {
    assert.equal(sanitizePurchaseBatch('  CI/BATCH  '), 'CI-BATCH')
  })

  test('formats the legacy code shape with a padded running number', ({ assert }) => {
    const code = formatMarkingCode({
      cityCode: 'GZ',
      purchaseBatch: 'CI/BATCH',
      purchaseDate: DateTime.fromISO('2026-12-11T10:00:00', { zone: 'Asia/Jakarta' }),
      shipmentMethod: 'SEA',
      runningNumber: 7,
    })
    assert.equal(code, 'GZ/CI-BATCH/LUMINA/11122026/SEA/007')
  })

  test('uses the Jakarta calendar day for the purchase date', ({ assert }) => {
    const date = markingCodePurchaseDate(DateTime.fromISO('2026-12-11T23:30:00Z'))
    assert.equal(date.toISODate(), '2026-12-12')
    assert.equal(date.hour, 0)
  })
})
