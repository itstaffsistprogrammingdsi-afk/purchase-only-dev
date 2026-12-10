import { test } from '@japa/runner'
import db from '@adonisjs/lucid/services/db'

test.group('Shared schema contract', () => {
  test('purchase-owned tables exist', async ({ assert }) => {
    const rows = await db.rawQuery<{ rows: { table_name: string }[] }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'purchase_master_data_requests',
          'purchase_reconciliation_runs',
          'purchase_reconciliation_exceptions',
          'purchase_audit_events'
        )
    `)

    assert.deepEqual(rows.rows.map((row) => row.table_name).sort(), [
      'purchase_audit_events',
      'purchase_master_data_requests',
      'purchase_reconciliation_exceptions',
      'purchase_reconciliation_runs',
    ])
  })

  test('bridge columns exist with the documented nullability', async ({ assert }) => {
    const rows = await db.rawQuery<{
      rows: { table_name: string; column_name: string; is_nullable: string }[]
    }>(`
      SELECT table_name, column_name, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name, column_name) IN (
          ('purchase_batches', 'id'),
          ('purchases', 'id'),
          ('purchase_details', 'purchase_id'),
          ('purchase_details', 'supplier_purchase_id'),
          ('marking_codes', 'purchase_id'),
          ('marking_code_details', 'purchase_detail_id')
        )
    `)

    const nullable = new Map(
      rows.rows.map((row) => [`${row.table_name}.${row.column_name}`, row.is_nullable])
    )

    assert.equal(nullable.get('purchase_batches.id'), 'NO')
    assert.equal(nullable.get('purchases.id'), 'NO')
    assert.equal(nullable.get('purchase_details.purchase_id'), 'YES')
    assert.equal(nullable.get('purchase_details.supplier_purchase_id'), 'YES')
    assert.equal(nullable.get('marking_codes.purchase_id'), 'YES')
    assert.equal(nullable.get('marking_code_details.purchase_detail_id'), 'NO')
  })

  test('payment method has no database enum, so the application must validate it', async ({
    assert,
  }) => {
    const rows = await db.rawQuery<{ rows: { count: string }[] }>(`
      SELECT COUNT(*)::text AS count
      FROM pg_constraint
      WHERE conrelid = 'purchase_payments'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%method%'
    `)

    assert.equal(rows.rows[0].count, '0')
  })

  test('reconciliation keeps one unresolved exception per detail and type', async ({ assert }) => {
    const rows = await db.rawQuery<{ rows: { indexdef: string }[] }>(`
      SELECT indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND tablename = 'purchase_reconciliation_exceptions'
        AND indexname = 'purchase_reconciliation_exceptions_unresolved_unique'
    `)

    assert.lengthOf(rows.rows, 1)
    assert.include(rows.rows[0].indexdef, 'WHERE')
    assert.include(rows.rows[0].indexdef, 'open')
  })
})
