const FALLBACK_CURRENCIES = [
  'IDR',
  'USD',
  'CNY',
  'EUR',
  'JPY',
  'SGD',
  'MYR',
  'GBP',
  'AUD',
  'HKD',
  'KRW',
  'TWD',
  'THB',
  'VND',
  'INR',
  'AED',
  'SAR',
]

function supportedCurrencyCodes() {
  const intl = Intl as typeof Intl & {
    supportedValuesOf?: (key: 'currency') => string[]
  }

  try {
    if (typeof intl.supportedValuesOf === 'function') {
      return intl.supportedValuesOf('currency')
    }
  } catch {
    // Fall through to the small fallback list on runtimes without currency data.
  }

  return FALLBACK_CURRENCIES
}

function currencyDisplayNames() {
  try {
    return new Intl.DisplayNames(['id'], { type: 'currency' })
  } catch {
    return null
  }
}

const displayNames = currencyDisplayNames()

export const currencyOptions = supportedCurrencyCodes()
  .map((code) => {
    const name = displayNames?.of(code)
    return {
      value: code,
      label: name ? `${code} - ${name}` : code,
    }
  })
  .sort((left, right) => left.value.localeCompare(right.value))
