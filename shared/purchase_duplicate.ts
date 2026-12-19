export type DuplicateItemLike = {
  name?: string | null
  variantName?: string | null
}

export type DuplicateVisitLike = {
  id: string
  name?: string | null
  supplierId?: string | null
  supplierName?: string | null
  supplierInvoiceNumber?: string | null
  invoiceDate?: string | null
  purchaseBatchId?: string | null
  batchNumber?: string | null
  items?: DuplicateItemLike[]
}

export type DuplicateCandidate = Omit<DuplicateVisitLike, 'id'> & { id?: string }

export type DuplicateMatch = {
  visit: DuplicateVisitLike & { id: string }
  score: number
  reasons: string[]
}

export function normalizeDuplicateText(value: string | null | undefined) {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizeInvoice(value: string | null | undefined) {
  return normalizeDuplicateText(value).replace(/\s+/g, '')
}

function sameSupplier(left: DuplicateCandidate, right: DuplicateVisitLike) {
  const leftId = normalizeDuplicateText(left.supplierId)
  const rightId = normalizeDuplicateText(right.supplierId)
  if (leftId && rightId) return leftId === rightId
  const leftName = normalizeDuplicateText(left.supplierName)
  const rightName = normalizeDuplicateText(right.supplierName)
  return Boolean(leftName && rightName && leftName === rightName)
}

function itemKeys(items: DuplicateItemLike[] | undefined) {
  const keys = new Set<string>()
  for (const item of items ?? []) {
    const name = normalizeDuplicateText(item.name)
    if (!name) continue
    const variant = normalizeDuplicateText(item.variantName)
    keys.add(variant ? `${name} :: ${variant}` : name)
  }
  return keys
}

function itemLabel(key: string) {
  return key.split(' :: ').join(' - ')
}

const MIN_SCORE = 40

/**
 * Mencari pembelian yang kemungkinan besar duplikat. Hasil hanya untuk
 * peringatan yang bisa dikonfirmasi; tidak pernah memblokir atau menghapus.
 */
export function findDuplicateVisits(
  candidate: DuplicateCandidate,
  existing: DuplicateVisitLike[],
  options: { excludeId?: string | null; limit?: number } = {}
): DuplicateMatch[] {
  const excludeId = options.excludeId ?? ''
  const limit = options.limit ?? 3
  const candidateInvoice = normalizeInvoice(candidate.supplierInvoiceNumber)
  const candidateDate = (candidate.invoiceDate ?? '').trim()
  const candidateBatch = normalizeDuplicateText(candidate.batchNumber)
  const candidateItems = itemKeys(candidate.items)
  const matches: DuplicateMatch[] = []

  for (const visit of existing) {
    if (!visit.id || visit.id === excludeId) continue
    const reasons: string[] = []
    let score = 0

    const sameVendor = sameSupplier(candidate, visit)
    const visitInvoice = normalizeInvoice(visit.supplierInvoiceNumber)
    const sameInvoice = Boolean(
      candidateInvoice && visitInvoice && candidateInvoice === visitInvoice
    )
    const visitDate = (visit.invoiceDate ?? '').trim()
    const sameDate = Boolean(candidateDate && visitDate && candidateDate === visitDate)
    const visitBatch = normalizeDuplicateText(visit.batchNumber)
    const sameBatch = Boolean(candidateBatch && visitBatch && candidateBatch === visitBatch)

    if (sameInvoice && sameVendor) {
      score += 100
      reasons.push('Nomor invoice dan supplier sama.')
    } else if (sameInvoice) {
      score += 45
      reasons.push('Nomor invoice sama.')
    }

    if (sameVendor && sameDate) {
      score += 60
      reasons.push('Supplier dan tanggal invoice sama.')
    }

    if (sameVendor && sameBatch) {
      score += 50
      reasons.push('Supplier dan batch sama.')
    }

    if (sameVendor && candidateItems.size > 0) {
      const visitItems = itemKeys(visit.items)
      const shared: string[] = []
      for (const key of candidateItems) {
        if (visitItems.has(key)) shared.push(key)
      }
      if (shared.length > 0) {
        score += 30 + Math.min(shared.length, 3) * 10
        reasons.push(
          `Item mirip: ${shared.slice(0, 3).map(itemLabel).join(', ')}${
            shared.length > 3 ? `, +${shared.length - 3}` : ''
          }.`
        )
      }
    }

    if (score >= MIN_SCORE) {
      matches.push({ visit, score, reasons })
    }
  }

  return matches
    .sort((left, right) => right.score - left.score || left.visit.id.localeCompare(right.visit.id))
    .slice(0, Math.max(0, limit))
}
