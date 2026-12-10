export class PaymentRuleError extends Error {}

export function normalizeBaseAmount(input: {
  amount: number
  currency: string
  purchaseCurrency: string
  exchangeRate?: number | null
}): number {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new PaymentRuleError('Amount must be greater than zero')
  }

  if (input.currency === input.purchaseCurrency) return input.amount

  if (!input.exchangeRate || input.exchangeRate <= 0) {
    throw new PaymentRuleError('Exchange rate is required when currencies differ')
  }

  return input.amount * input.exchangeRate
}

export function assertPaymentWithinTotal(input: {
  purchaseTotal: number
  existingPaid: number
  newBaseAmount: number
  replacedBaseAmount?: number
}): void {
  const alreadyPaid = input.existingPaid - (input.replacedBaseAmount ?? 0)
  const nextTotal = alreadyPaid + input.newBaseAmount

  if (nextTotal > input.purchaseTotal) {
    throw new PaymentRuleError('Total payment cannot exceed the purchase total')
  }
}
