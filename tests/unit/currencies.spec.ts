import { test } from '@japa/runner'
import { currencyOptions } from '../../shared/currencies.js'

test.group('Currency options', () => {
  test('exposes the world currency list with readable labels', ({ assert }) => {
    assert.isAtLeast(currencyOptions.length, 10)

    for (const code of ['IDR', 'USD', 'CNY', 'EUR', 'JPY']) {
      const option = currencyOptions.find((row) => row.value === code)
      assert.isDefined(option)
      assert.include(option!.label, code)
    }
  })

  test('sorts currencies by ISO code', ({ assert }) => {
    const codes = currencyOptions.map((row) => row.value)
    const sorted = [...codes].sort((left, right) => left.localeCompare(right))
    assert.deepEqual(codes, sorted)
  })
})
