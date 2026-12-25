import { test } from '@japa/runner'
import {
  formatItemElapsed,
  itemSlaState,
  itemSlaStatusLabel,
  ITEM_SLA_MAX_SECONDS,
  ITEM_SLA_MIN_SECONDS,
} from '../../shared/item_sla.js'

test.group('Item SLA', () => {
  test('uses 30–60 seconds per SKU target', ({ assert }) => {
    assert.equal(ITEM_SLA_MIN_SECONDS, 30)
    assert.equal(ITEM_SLA_MAX_SECONDS, 60)
    assert.equal(itemSlaState(0), 'fast')
    assert.equal(itemSlaState(29), 'fast')
    assert.equal(itemSlaState(30), 'within')
    assert.equal(itemSlaState(60), 'within')
    assert.equal(itemSlaState(61), 'over')
  })

  test('formats elapsed timer and status labels', ({ assert }) => {
    assert.equal(formatItemElapsed(0), '00:00')
    assert.equal(formatItemElapsed(42), '00:42')
    assert.equal(formatItemElapsed(75), '01:15')
    assert.equal(formatItemElapsed(-5), '00:00')
    assert.equal(itemSlaStatusLabel(20), 'Lebih cepat dari 30 dtk')
    assert.equal(itemSlaStatusLabel(45), 'Dalam target SLA')
    assert.equal(itemSlaStatusLabel(90), 'Lewat target 60 dtk')
  })
})
