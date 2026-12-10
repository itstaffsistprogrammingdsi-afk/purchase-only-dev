import db from '@adonisjs/lucid/services/db'

export type ReceiptRow = {
  purchase_detail_id: string
  ordered_qty: string
  received_qty: string
  remaining_qty: string
  inbound_item_count: string
}

export type StorageRow = {
  purchase_detail_id: string
  stored_qty: string
  last_stored_at: string | null
}

export type ComponentStorageRow = {
  purchase_detail_id: string
  received_good_qty: string
  stored_component_qty: string
}

/**
 * Every query in this repository only reads Warehouse-owned tables. It must
 * never insert, update, or delete them.
 */
export default class WarehouseReadRepository {
  static async receiptSummary(purchaseDetailIds: string[]): Promise<ReceiptRow[]> {
    if (purchaseDetailIds.length === 0) return []

    const result = await db.rawQuery<{ rows: ReceiptRow[] }>(
      `
        SELECT
          pd.id AS purchase_detail_id,
          pd.qty::text AS ordered_qty,
          COALESCE(SUM(ii.received_qty), 0)::text AS received_qty,
          (pd.qty - COALESCE(SUM(ii.received_qty), 0))::text AS remaining_qty,
          COUNT(ii.id)::text AS inbound_item_count
        FROM purchase_details pd
        LEFT JOIN inbound_items ii ON ii.purchase_detail_id = pd.id
        WHERE pd.id = ANY(?::uuid[])
        GROUP BY pd.id, pd.qty
      `,
      [purchaseDetailIds]
    )

    return result.rows
  }

  static async finishedStorageSummary(purchaseDetailIds: string[]): Promise<StorageRow[]> {
    if (purchaseDetailIds.length === 0) return []

    const result = await db.rawQuery<{ rows: StorageRow[] }>(
      `
        SELECT
          su.purchase_detail_id,
          COUNT(*) FILTER (WHERE su.stored_at IS NOT NULL)::text AS stored_qty,
          MAX(su.stored_at)::text AS last_stored_at
        FROM stock_units su
        WHERE su.purchase_detail_id = ANY(?::uuid[])
        GROUP BY su.purchase_detail_id
      `,
      [purchaseDetailIds]
    )

    return result.rows
  }

  /**
   * Aggregates receipts and lots in separate CTEs so multiple receipts and
   * multiple lots cannot multiply each other.
   */
  static async componentStorageSummary(
    purchaseDetailIds: string[]
  ): Promise<ComponentStorageRow[]> {
    if (purchaseDetailIds.length === 0) return []

    const result = await db.rawQuery<{ rows: ComponentStorageRow[] }>(
      `
        WITH received AS (
          SELECT
            pdc.purchase_detail_id,
            COALESCE(SUM(icr.good_qty), 0) AS received_good_qty
          FROM purchase_detail_components pdc
          LEFT JOIN inbound_component_receipts icr
            ON icr.purchase_detail_component_id = pdc.id
          WHERE pdc.purchase_detail_id = ANY(?::uuid[])
          GROUP BY pdc.purchase_detail_id
        ),
        stored AS (
          SELECT
            pdc.purchase_detail_id,
            COALESCE(SUM(csl.initial_quantity), 0) AS stored_component_qty
          FROM purchase_detail_components pdc
          LEFT JOIN component_stock_lots csl
            ON csl.purchase_detail_component_id = pdc.id
            AND csl.stored_at IS NOT NULL
          WHERE pdc.purchase_detail_id = ANY(?::uuid[])
          GROUP BY pdc.purchase_detail_id
        )
        SELECT
          received.purchase_detail_id,
          received.received_good_qty::text AS received_good_qty,
          COALESCE(stored.stored_component_qty, 0)::text AS stored_component_qty
        FROM received
        LEFT JOIN stored ON stored.purchase_detail_id = received.purchase_detail_id
      `,
      [purchaseDetailIds, purchaseDetailIds]
    )

    return result.rows
  }
}
