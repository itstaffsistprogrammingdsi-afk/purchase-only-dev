import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'
import WarehouseReadRepository from '#services/warehouse_read_repository'

test.group('Warehouse read model', () => {
  test('receipt summary matches an independent aggregate', async ({ assert }) => {
    const details = await db.from('purchase_details').select('id', 'qty').limit(10)
    const ids = details.map((row) => row.id as string)

    const summary = await WarehouseReadRepository.receiptSummary(ids)
    assert.lengthOf(summary, ids.length)

    const direct = await db.rawQuery<{
      rows: { purchase_detail_id: string; received_qty: string }[]
    }>(
      `
        SELECT purchase_detail_id, COALESCE(SUM(received_qty), 0)::text AS received_qty
        FROM inbound_items
        WHERE purchase_detail_id = ANY(?::uuid[])
        GROUP BY purchase_detail_id
      `,
      [ids]
    )

    const directByDetail = new Map(
      direct.rows.map((row) => [row.purchase_detail_id, Number(row.received_qty)])
    )

    for (const row of summary) {
      const ordered = details.find((detail) => detail.id === row.purchase_detail_id)!
      assert.equal(Number(row.ordered_qty), Number(ordered.qty))
      assert.equal(Number(row.received_qty), directByDetail.get(row.purchase_detail_id) ?? 0)
      assert.equal(Number(row.remaining_qty), Number(row.ordered_qty) - Number(row.received_qty))
    }
  })

  test('stored quantity only counts stock units with stored_at', async ({ assert }) => {
    const detail = await db
      .from('stock_units')
      .select('purchase_detail_id')
      .whereNotNull('stored_at')
      .first()

    if (!detail) return

    const rows = await WarehouseReadRepository.finishedStorageSummary([detail.purchase_detail_id])
    const direct = await db
      .from('stock_units')
      .where('purchase_detail_id', detail.purchase_detail_id)
      .whereNotNull('stored_at')
      .count('* as total')

    assert.lengthOf(rows, 1)
    assert.equal(Number(rows[0].stored_qty), Number(direct[0].total))
  })

  test('component aggregation does not multiply receipts by lots', async ({ assert }) => {
    const detail = await db.from('purchase_detail_components').select('purchase_detail_id').first()

    if (!detail) return

    const rows = await WarehouseReadRepository.componentStorageSummary([detail.purchase_detail_id])

    const received = await db.rawQuery<{ rows: { total: string }[] }>(
      `
        SELECT COALESCE(SUM(icr.good_qty), 0)::text AS total
        FROM inbound_component_receipts icr
        JOIN purchase_detail_components pdc ON pdc.id = icr.purchase_detail_component_id
        WHERE pdc.purchase_detail_id = ?
      `,
      [detail.purchase_detail_id]
    )

    const stored = await db.rawQuery<{ rows: { total: string }[] }>(
      `
        SELECT COALESCE(SUM(csl.initial_quantity), 0)::text AS total
        FROM component_stock_lots csl
        JOIN purchase_detail_components pdc ON pdc.id = csl.purchase_detail_component_id
        WHERE pdc.purchase_detail_id = ? AND csl.stored_at IS NOT NULL
      `,
      [detail.purchase_detail_id]
    )

    assert.lengthOf(rows, 1)
    assert.equal(Number(rows[0].received_good_qty), Number(received.rows[0].total))
    assert.equal(Number(rows[0].stored_component_qty), Number(stored.rows[0].total))
  })

  test('an empty id list does not query the warehouse tables', async ({ assert }) => {
    assert.deepEqual(await WarehouseReadRepository.receiptSummary([]), [])
    assert.deepEqual(await WarehouseReadRepository.finishedStorageSummary([]), [])
    assert.deepEqual(await WarehouseReadRepository.componentStorageSummary([]), [])
  })
})
