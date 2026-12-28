import { test } from '@japa/runner'
import {
  derivePurchaseStatus,
  isComponentFullyStored,
  isFullyStored,
} from '#services/purchase_status_service'
import { DerivedPurchaseStatus } from '#types/enums'

const base = {
  supplierPurchaseStatus: 'finalized' as const,
  orderedQty: 10,
  receivedQty: 0,
  storedQty: 0,
  hasDestination: true,
  hasCode: true,
  measurementStatus: 'completed' as const,
}

test.group('Purchase status derivation', () => {
  test('draft supplier purchase is always draft', ({ assert }) => {
    assert.equal(
      derivePurchaseStatus({ ...base, supplierPurchaseStatus: 'draft' }),
      DerivedPurchaseStatus.draft
    )
  })

  test('finalized detail without destination or code is not ready for inbound', ({ assert }) => {
    assert.equal(
      derivePurchaseStatus({ ...base, hasDestination: false }),
      DerivedPurchaseStatus.draft
    )
    assert.equal(derivePurchaseStatus({ ...base, hasCode: false }), DerivedPurchaseStatus.draft)
  })

  test('finalized detail with no receipt is ready for inbound only after measurement', ({
    assert,
  }) => {
    assert.equal(derivePurchaseStatus(base), DerivedPurchaseStatus.ready_for_inbound)
    assert.equal(
      derivePurchaseStatus({ ...base, measurementStatus: 'pending' }),
      DerivedPurchaseStatus.pending_measurement
    )
    assert.equal(
      derivePurchaseStatus({ ...base, measurementStatus: undefined }),
      DerivedPurchaseStatus.pending_measurement
    )
    assert.equal(
      derivePurchaseStatus({ ...base, measurementStatus: 'not_required' }),
      DerivedPurchaseStatus.ready_for_inbound
    )
  })

  test('already received detail keeps receipt status even if measurement is pending', ({
    assert,
  }) => {
    assert.equal(
      derivePurchaseStatus({ ...base, receivedQty: 4, measurementStatus: 'pending' }),
      DerivedPurchaseStatus.partially_received
    )
    assert.equal(
      derivePurchaseStatus({ ...base, receivedQty: 10, measurementStatus: 'pending' }),
      DerivedPurchaseStatus.received
    )
  })

  test('partial, full, and over receipt are distinguished', ({ assert }) => {
    assert.equal(
      derivePurchaseStatus({ ...base, receivedQty: 4 }),
      DerivedPurchaseStatus.partially_received
    )
    assert.equal(derivePurchaseStatus({ ...base, receivedQty: 10 }), DerivedPurchaseStatus.received)
    assert.equal(
      derivePurchaseStatus({ ...base, receivedQty: 12 }),
      DerivedPurchaseStatus.over_received
    )
  })

  test('cancelled supplier purchase wins over receipt data', ({ assert }) => {
    assert.equal(
      derivePurchaseStatus({ ...base, supplierPurchaseStatus: 'cancelled', receivedQty: 10 }),
      DerivedPurchaseStatus.cancelled
    )
  })

  test('stored never counts zero receipts as fully stored', ({ assert }) => {
    assert.isFalse(isFullyStored({ receivedQty: 0, storedQty: 0 }))
    assert.isTrue(isFullyStored({ receivedQty: 5, storedQty: 5 }))
    assert.isFalse(isFullyStored({ receivedQty: 5, storedQty: 4 }))
  })

  test('component storage compares good receipts with stored lots', ({ assert }) => {
    assert.isFalse(isComponentFullyStored({ receivedGoodQty: 0, storedComponentQty: 0 }))
    assert.isTrue(isComponentFullyStored({ receivedGoodQty: 8, storedComponentQty: 8 }))
    assert.isFalse(isComponentFullyStored({ receivedGoodQty: 8, storedComponentQty: 7 }))
  })
})
