import { test } from '@japa/runner'
import { cmToMm, formatCm, mmToCm } from '../../shared/measure/units.js'

test.group('Measure units', () => {
  test('converts mm to cm with up to two decimals', ({ assert }) => {
    assert.equal(mmToCm(120), 12)
    assert.equal(mmToCm(73.1), 7.31)
    assert.equal(mmToCm(43), 4.3)
    assert.equal(formatCm(119.955), '12')
  })

  test('converts cm input back to mm with one decimal', ({ assert }) => {
    assert.equal(cmToMm(4.3), 43)
    assert.equal(cmToMm(7.31), 73.1)
    assert.equal(cmToMm(12), 120)
    assert.equal(cmToMm(12.345), 123.5)
  })
})
