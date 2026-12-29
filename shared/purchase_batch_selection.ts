export type BatchSelection = {
  mode: 'existing' | 'new' | 'none'
  batchId: string
  batchNumber: string
}

export type BatchDisplayDetails = {
  purchaseType: 'Impor' | 'Lokal'
  countries: string
  departureDate: string
}

export function visitBatchFields(selection: BatchSelection) {
  return selection.mode === 'existing'
    ? { purchaseBatchId: selection.batchId.trim() || null, batchNumber: null }
    : selection.mode === 'new'
      ? { purchaseBatchId: null, batchNumber: selection.batchNumber.trim() || null }
      : { purchaseBatchId: null, batchNumber: null }
}

export function switchBatchMode(selection: BatchSelection, mode: BatchSelection['mode']) {
  return {
    mode,
    batchId: '',
    batchNumber: mode === 'none' ? '' : selection.batchNumber,
  } satisfies BatchSelection
}

export function batchDisplayDetails(data: Record<string, unknown>): BatchDisplayDetails {
  const countries = Array.isArray(data.countries)
    ? data.countries.map(String)
    : typeof data.country === 'string' && data.country
      ? [data.country]
      : []
  const departureDate =
    typeof data.departureDate === 'string' ? data.departureDate.slice(0, 10) : ''

  return {
    purchaseType: data.purchaseType === 'import' ? 'Impor' : 'Lokal',
    countries: countries.join(', '),
    departureDate,
  }
}
