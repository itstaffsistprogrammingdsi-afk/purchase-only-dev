import db from '@adonisjs/lucid/services/db'
import Warehouse from '#models/warehouse'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'
import type { WarehouseType } from '#types/enums'

export class WarehouseError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type WarehouseInput = {
  name: string
  code: string
  type: WarehouseType
  location?: string | null
  description?: string | null
}

/**
 * Every column that references warehouses. Deleting a warehouse that is still
 * used would either fail on a foreign key or cascade into operational WMS rows,
 * so the guard refuses the delete with a readable message instead.
 */
const USAGE_COLUMNS = [
  ['component_stock_lots', 'warehouse_id'],
  ['component_stock_movements', 'warehouse_id'],
  ['inbounds', 'warehouse_id'],
  ['outbounds', 'destination_warehouse_id'],
  ['outbounds', 'source_warehouse_id'],
  ['purchase_details', 'target_warehouse_id'],
  ['purchase_requests', 'requester_warehouse_id'],
  ['purchase_requests', 'source_warehouse_id'],
  ['stock_movements', 'warehouse_id'],
  ['stock_transfer_items', 'destination_warehouse_id'],
  ['stock_transfers', 'from_warehouse_id'],
  ['stock_units', 'warehouse_id'],
  ['stocks', 'warehouse_id'],
  ['storage_sessions', 'warehouse_id'],
  ['supplier_purchase_items', 'target_warehouse_id'],
  ['warehouse_floor_plans', 'warehouse_id'],
  ['warehouse_zones', 'warehouse_id'],
] as const

export default class WarehouseService {
  static async create(actor: User, input: WarehouseInput) {
    await this.assertUniqueCode(input.code)

    return db.transaction(async (trx) => {
      const warehouse = await Warehouse.create(
        {
          name: input.name,
          code: input.code,
          type: input.type,
          location: input.location ?? null,
          description: input.description ?? null,
        },
        { client: trx }
      )

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'warehouse.created',
          resourceType: 'warehouse',
          resourceId: warehouse.id,
          newValues: this.auditValues(warehouse),
        },
        trx
      )

      return warehouse
    })
  }

  static async update(actor: User, warehouseId: string, input: WarehouseInput) {
    const existing = await Warehouse.find(warehouseId)
    if (!existing) throw new WarehouseError('Gudang tidak ditemukan', 404)

    await this.assertUniqueCode(input.code, warehouseId)

    return db.transaction(async (trx) => {
      await Warehouse.query({ client: trx })
        .where('id', warehouseId)
        .update({
          name: input.name,
          code: input.code,
          type: input.type,
          location: input.location ?? null,
          description: input.description ?? null,
        })

      const updated = await Warehouse.query({ client: trx }).where('id', warehouseId).firstOrFail()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'warehouse.updated',
          resourceType: 'warehouse',
          resourceId: warehouseId,
          oldValues: this.auditValues(existing),
          newValues: this.auditValues(updated),
        },
        trx
      )

      return updated
    })
  }

  static async destroy(actor: User, warehouseId: string) {
    const existing = await Warehouse.find(warehouseId)
    if (!existing) throw new WarehouseError('Gudang tidak ditemukan', 404)

    if (await this.isUsed(warehouseId)) {
      throw new WarehouseError(
        'Gudang masih dipakai oleh data purchase atau stok dan tidak bisa dihapus',
        409
      )
    }

    await db.transaction(async (trx) => {
      await Warehouse.query({ client: trx }).where('id', warehouseId).delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'warehouse.deleted',
          resourceType: 'warehouse',
          resourceId: warehouseId,
          oldValues: this.auditValues(existing),
        },
        trx
      )
    })
  }

  private static async assertUniqueCode(code: string, exceptId?: string) {
    const query = db.from('warehouses').whereILike('code', code)
    if (exceptId) query.whereNot('id', exceptId)

    if (await query.first()) {
      throw new WarehouseError(`Kode gudang "${code}" sudah dipakai`, 409)
    }
  }

  private static async isUsed(warehouseId: string) {
    const counts = await Promise.all(
      USAGE_COLUMNS.map(([table, column]) =>
        db.from(table).where(column, warehouseId).count('* as total')
      )
    )

    return counts.some((row) => Number(row[0].total) > 0)
  }

  private static auditValues(warehouse: Warehouse) {
    return {
      name: warehouse.name,
      code: warehouse.code,
      type: warehouse.type,
      location: warehouse.location,
      description: warehouse.description,
    }
  }
}
