export type SearchableVisitStatus = 'pending' | 'syncing' | 'failed' | 'sent'

export type SearchableVisit = {
  id: string
  name: string
  supplierName?: string | null
  supplierInvoiceNumber?: string | null
  batchNumber?: string | null
  notes?: string | null
  itemSearch?: string | null
  invoiceDate?: string | null
  createdAt?: number | null
  updatedAt: number
  syncStatus: SearchableVisitStatus
}

export type VisitSyncFilter = 'all' | 'unsent' | 'failed' | 'sent'

export type VisitFilter = {
  query?: string
  status?: VisitSyncFilter
  dateFrom?: string
  dateTo?: string
}

export function normalizeSearch(value: string | null | undefined) {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function localDateKey(timestamp: number) {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function visitDateKey(
  visit: Pick<SearchableVisit, 'invoiceDate' | 'createdAt' | 'updatedAt'>
) {
  const invoiceDate = (visit.invoiceDate ?? '').trim().slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) return invoiceDate
  const timestamp = visit.createdAt ?? visit.updatedAt
  return Number.isFinite(timestamp) ? localDateKey(timestamp) : ''
}

export function visitSearchHaystack(visit: SearchableVisit) {
  return normalizeSearch(
    [
      visit.name,
      visit.supplierName,
      visit.supplierInvoiceNumber,
      visit.batchNumber,
      visit.notes,
      visit.itemSearch,
    ]
      .filter(Boolean)
      .join(' ')
  )
}

export function matchesStatus(visit: Pick<SearchableVisit, 'syncStatus'>, filter: VisitSyncFilter) {
  if (filter === 'all') return true
  if (filter === 'sent') return visit.syncStatus === 'sent'
  if (filter === 'failed') return visit.syncStatus === 'failed'
  return visit.syncStatus !== 'sent'
}

export function filterSearchableVisits<T extends SearchableVisit>(
  visits: T[],
  filter: VisitFilter
): T[] {
  const tokens = normalizeSearch(filter.query).split(' ').filter(Boolean)
  const status = filter.status ?? 'all'
  const dateFrom = (filter.dateFrom ?? '').trim()
  const dateTo = (filter.dateTo ?? '').trim()

  return visits.filter((visit) => {
    if (!matchesStatus(visit, status)) return false

    if (tokens.length > 0) {
      const haystack = visitSearchHaystack(visit)
      if (!tokens.every((token) => haystack.includes(token))) return false
    }

    if (dateFrom || dateTo) {
      const key = visitDateKey(visit)
      if (!key) return false
      if (dateFrom && key < dateFrom) return false
      if (dateTo && key > dateTo) return false
    }

    return true
  })
}
