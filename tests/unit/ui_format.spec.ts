import { test } from '@japa/runner'
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatQuantity,
} from '../../shared/format.js'
import { statusMeta } from '../../shared/status.js'

test.group('UI formatting', () => {
  test('formats numbers with Indonesian thousands separators', ({ assert }) => {
    assert.equal(formatNumber(1234567), '1.234.567')
    assert.equal(formatQuantity(0.005), '0,005')
    assert.equal(formatNumber('12.5', 1), '12,5')
  })

  test('formats money without unnecessary decimals', ({ assert }) => {
    assert.equal(formatCurrency(14000000, 'IDR'), 'IDR 14.000.000')
    assert.equal(formatCurrency(0, 'CNY'), 'CNY 0')
    assert.equal(formatCurrency(1234.5, 'IDR'), 'IDR 1.235')
  })

  test('formats dates consistently', ({ assert }) => {
    assert.equal(formatDate('2026-06-10T08:41:00Z'), '10 Jun 2026')
    assert.include(formatDateTime('2026-06-10T08:41:00Z'), '10 Jun 2026')
  })
})

test.group('UI status metadata', () => {
  test('maps purchase statuses to Indonesian labels and tones', ({ assert }) => {
    assert.deepEqual(statusMeta('draft'), { label: 'Belum selesai', tone: 'neutral' })
    assert.deepEqual(statusMeta('submitted'), { label: 'Diajukan', tone: 'info' })
    assert.deepEqual(statusMeta('approved'), { label: 'Disetujui', tone: 'success' })
    assert.deepEqual(statusMeta('finalized'), { label: 'Selesai', tone: 'success' })
  })

  test('falls back to a readable label for unknown statuses', ({ assert }) => {
    assert.deepEqual(statusMeta('waiting_vendor'), {
      label: 'Waiting vendor',
      tone: 'neutral',
    })
    assert.deepEqual(statusMeta(null), { label: '-', tone: 'neutral' })
  })
})
