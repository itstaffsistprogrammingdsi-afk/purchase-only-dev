import { test } from '@japa/runner'
import { deriveExceptionCandidates } from '../../app/services/reconciliation_service.js'

test.group('Reconciliation exception rules', () => {
  test('flags over receipt and storage gap independently', ({ assert }) => {
    const candidates = deriveExceptionCandidates({
      id: 'detail-1',
      purchase_id: 'purchase-1',
      ordered_qty: '10',
      received_qty: '12',
      stored_qty: '8',
      target_warehouse_id: 'warehouse-1',
      target_division_id: 'division-1',
    })

    assert.deepEqual(
      candidates.map((candidate) => candidate.type),
      ['over_receipt', 'storage_gap']
    )
    assert.equal(candidates[0].varianceQty, 2)
    assert.equal(candidates[1].varianceQty, 4)
  })

  test('flags missing bridge and missing destination master', ({ assert }) => {
    const candidates = deriveExceptionCandidates({
      id: 'detail-2',
      purchase_id: null,
      ordered_qty: '5',
      received_qty: '0',
      stored_qty: '0',
      target_warehouse_id: null,
      target_division_id: null,
    })

    assert.deepEqual(
      candidates.map((candidate) => candidate.type),
      ['missing_bridge', 'missing_master']
    )
  })

  test('does not create an exception for a clean detail', ({ assert }) => {
    const candidates = deriveExceptionCandidates({
      id: 'detail-3',
      purchase_id: 'purchase-3',
      ordered_qty: '10',
      received_qty: '10',
      stored_qty: '10',
      target_warehouse_id: 'warehouse-1',
      target_division_id: 'division-1',
    })

    assert.deepEqual(candidates, [])
  })
})
