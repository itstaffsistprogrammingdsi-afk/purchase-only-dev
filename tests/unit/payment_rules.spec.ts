import { test } from '@japa/runner'
import {
  PaymentRuleError,
  assertPaymentWithinTotal,
  normalizeBaseAmount,
} from '#services/payment_rules'

test.group('Payment rules', () => {
  test('same currency keeps the nominal amount', ({ assert }) => {
    assert.equal(
      normalizeBaseAmount({ amount: 250_000, currency: 'IDR', purchaseCurrency: 'IDR' }),
      250_000
    )
  })

  test('different currency requires a positive exchange rate', ({ assert }) => {
    assert.throws(
      () => normalizeBaseAmount({ amount: 100, currency: 'USD', purchaseCurrency: 'IDR' }),
      PaymentRuleError
    )
    assert.throws(
      () =>
        normalizeBaseAmount({
          amount: 100,
          currency: 'USD',
          purchaseCurrency: 'IDR',
          exchangeRate: 0,
        }),
      PaymentRuleError
    )
  })

  test('different currency is normalized with the exchange rate', ({ assert }) => {
    assert.equal(
      normalizeBaseAmount({
        amount: 100,
        currency: 'USD',
        purchaseCurrency: 'IDR',
        exchangeRate: 16_000,
      }),
      1_600_000
    )
  })

  test('amount must be positive', ({ assert }) => {
    assert.throws(
      () => normalizeBaseAmount({ amount: 0, currency: 'IDR', purchaseCurrency: 'IDR' }),
      PaymentRuleError
    )
  })

  test('payment may equal but never exceed the purchase total', ({ assert }) => {
    assert.doesNotThrow(() =>
      assertPaymentWithinTotal({
        purchaseTotal: 1_000_000,
        existingPaid: 250_000,
        newBaseAmount: 750_000,
      })
    )
    assert.throws(
      () =>
        assertPaymentWithinTotal({
          purchaseTotal: 1_000_000,
          existingPaid: 250_000,
          newBaseAmount: 750_001,
        }),
      PaymentRuleError
    )
  })

  test('replacement payment excludes the previous value before validating', ({ assert }) => {
    assert.doesNotThrow(() =>
      assertPaymentWithinTotal({
        purchaseTotal: 1_000_000,
        existingPaid: 1_000_000,
        newBaseAmount: 250_000,
        replacedBaseAmount: 250_000,
      })
    )
    assert.throws(
      () =>
        assertPaymentWithinTotal({
          purchaseTotal: 1_000_000,
          existingPaid: 1_000_000,
          newBaseAmount: 250_001,
          replacedBaseAmount: 250_000,
        }),
      PaymentRuleError
    )
  })
})
