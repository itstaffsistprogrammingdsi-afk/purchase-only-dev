import db from '@adonisjs/lucid/services/db'
import Unit from '#models/unit'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

export class UnitError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type UnitInput = {
  name: string
  description?: string | null
}

export default class UnitService {
  static async create(actor: User, input: UnitInput) {
    await this.assertUniqueName(input.name)

    return db.transaction(async (trx) => {
      const unit = await Unit.create(
        {
          name: input.name,
          description: input.description ?? null,
        },
        { client: trx }
      )

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'unit.created',
          resourceType: 'unit',
          resourceId: unit.id,
          newValues: this.auditValues(unit),
        },
        trx
      )

      return unit
    })
  }

  static async update(actor: User, unitId: string, input: UnitInput) {
    const existing = await Unit.find(unitId)
    if (!existing) throw new UnitError('Satuan produk tidak ditemukan', 404)

    await this.assertUniqueName(input.name, unitId)

    return db.transaction(async (trx) => {
      await Unit.query({ client: trx })
        .where('id', unitId)
        .update({
          name: input.name,
          description: input.description ?? null,
        })

      const updated = await Unit.query({ client: trx }).where('id', unitId).firstOrFail()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'unit.updated',
          resourceType: 'unit',
          resourceId: unitId,
          oldValues: this.auditValues(existing),
          newValues: this.auditValues(updated),
        },
        trx
      )

      return updated
    })
  }

  static async destroy(actor: User, unitId: string) {
    const existing = await Unit.find(unitId)
    if (!existing) throw new UnitError('Satuan produk tidak ditemukan', 404)

    const usage = await this.usage(unitId)
    if (usage > 0) {
      throw new UnitError(
        `Satuan produk masih dipakai oleh ${usage} produk dan tidak bisa dihapus`,
        409
      )
    }

    await db.transaction(async (trx) => {
      await Unit.query({ client: trx }).where('id', unitId).delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'unit.deleted',
          resourceType: 'unit',
          resourceId: unitId,
          oldValues: this.auditValues(existing),
        },
        trx
      )
    })
  }

  private static async assertUniqueName(name: string, exceptId?: string) {
    const query = db.from('product_units').whereILike('name', name)
    if (exceptId) query.whereNot('id', exceptId)

    if (await query.first()) {
      throw new UnitError(`Satuan produk "${name}" sudah dipakai`, 409)
    }
  }

  private static async usage(unitId: string) {
    const products = await db.from('products').where('unit_id', unitId).count('* as total')
    return Number(products[0].total)
  }

  private static auditValues(unit: Unit) {
    return {
      name: unit.name,
      description: unit.description,
    }
  }
}
