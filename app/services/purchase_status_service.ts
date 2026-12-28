import { DerivedPurchaseStatus } from '#types/enums'

export type StatusInput = {
  supplierPurchaseStatus: 'draft' | 'finalized' | 'cancelled'
  orderedQty: number
  receivedQty: number
  storedQty: number
  hasDestination: boolean
  hasCode: boolean
  measurementStatus?: 'pending' | 'completed' | 'not_required' | null
}

/**
 * Phase 1 derives status from existing columns. No new status column is added
 * to `purchase_details`, so the warehouse queries keep working unchanged.
 */
export function derivePurchaseStatus(input: StatusInput): DerivedPurchaseStatus {
  if (input.supplierPurchaseStatus === 'cancelled') return DerivedPurchaseStatus.cancelled
  if (input.supplierPurchaseStatus === 'draft') return DerivedPurchaseStatus.draft

  if (!input.hasDestination || !input.hasCode || input.orderedQty <= 0) {
    return DerivedPurchaseStatus.draft
  }

  if (input.receivedQty <= 0) {
    const measured =
      input.measurementStatus === 'completed' || input.measurementStatus === 'not_required'
    return measured
      ? DerivedPurchaseStatus.ready_for_inbound
      : DerivedPurchaseStatus.pending_measurement
  }
  if (input.receivedQty > input.orderedQty) return DerivedPurchaseStatus.over_received
  if (input.receivedQty === input.orderedQty) return DerivedPurchaseStatus.received
  return DerivedPurchaseStatus.partially_received
}

export function isFullyStored(input: { receivedQty: number; storedQty: number }): boolean {
  return input.receivedQty > 0 && input.storedQty >= input.receivedQty
}

export function isComponentFullyStored(input: {
  receivedGoodQty: number
  storedComponentQty: number
}): boolean {
  return input.receivedGoodQty > 0 && input.storedComponentQty >= input.receivedGoodQty
}
