const idNumber = new Intl.NumberFormat('id-ID')

/**
 * Numbers use Indonesian thousands separators everywhere: 1.234.567.
 * Quantity keeps up to three decimals but drops trailing zeroes.
 */
export function formatNumber(value: string | number | null | undefined, maximumFractionDigits = 0) {
  if (value === null || value === undefined || value === '') return '-'
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return '-'

  return new Intl.NumberFormat('id-ID', {
    maximumFractionDigits,
    minimumFractionDigits: 0,
  }).format(number)
}

export function formatQuantity(value: string | number | null | undefined) {
  return formatNumber(value, 3)
}

export function formatCurrency(
  value: string | number | null | undefined,
  currency = 'IDR',
  maximumFractionDigits = 0
) {
  if (value === null || value === undefined || value === '') return '-'
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return '-'

  try {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      maximumFractionDigits,
    })
      .format(number)
      .replaceAll('\u00a0', ' ')
  } catch {
    return `${currency} ${idNumber.format(number)}`
  }
}

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return '-'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(date)
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return '-'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '-'

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function formatPercent(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value)
}
