import db from '@adonisjs/lucid/services/db'
import Division from '#models/division'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

export class DivisionError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type DivisionInput = {
  name: string
  code: string
  description?: string | null
}

export default class DivisionService {
  static async create(actor: User, input: DivisionInput) {
    await this.assertUniqueCode(input.code)

    return db.transaction(async (trx) => {
      const division = await Division.create(
        {
          name: input.name,
          code: input.code,
          description: input.description ?? null,
        },
        { client: trx }
      )

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'division.created',
          resourceType: 'division',
          resourceId: division.id,
          newValues: this.auditValues(division),
        },
        trx
      )

      return division
    })
  }

  static async update(actor: User, divisionId: string, input: DivisionInput) {
    const existing = await Division.find(divisionId)
    if (!existing) throw new DivisionError('Divisi tidak ditemukan', 404)

    await this.assertUniqueCode(input.code, divisionId)

    return db.transaction(async (trx) => {
      await Division.query({ client: trx })
        .where('id', divisionId)
        .update({
          name: input.name,
          code: input.code,
          description: input.description ?? null,
        })

      const updated = await Division.query({ client: trx }).where('id', divisionId).firstOrFail()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'division.updated',
          resourceType: 'division',
          resourceId: divisionId,
          oldValues: this.auditValues(existing),
          newValues: this.auditValues(updated),
        },
        trx
      )

      return updated
    })
  }

  static async destroy(actor: User, divisionId: string) {
    const existing = await Division.find(divisionId)
    if (!existing) throw new DivisionError('Divisi tidak ditemukan', 404)

    const usage = await this.usage(divisionId)
    if (usage > 0) {
      throw new DivisionError(
        `Divisi masih dipakai oleh ${usage} data purchase dan tidak bisa dihapus`,
        409
      )
    }

    await db.transaction(async (trx) => {
      await Division.query({ client: trx }).where('id', divisionId).delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'division.deleted',
          resourceType: 'division',
          resourceId: divisionId,
          oldValues: this.auditValues(existing),
        },
        trx
      )
    })
  }

  private static async assertUniqueCode(code: string, exceptId?: string) {
    const query = db.from('divisions').whereRaw('lower(code) = ?', [code.toLowerCase()])
    if (exceptId) query.whereNot('id', exceptId)

    if (await query.first()) {
      throw new DivisionError(`Kode divisi "${code}" sudah dipakai`, 409)
    }
  }

  private static async usage(divisionId: string) {
    const [requests, details, items] = await Promise.all([
      db.from('purchase_requests').where('requester_division_id', divisionId).count('* as total'),
      db.from('purchase_details').where('target_division_id', divisionId).count('* as total'),
      db
        .from('supplier_purchase_items')
        .where('target_division_id', divisionId)
        .count('* as total'),
    ])

    return [requests, details, items].reduce((total, row) => total + Number(row[0].total), 0)
  }

  private static auditValues(division: Division) {
    return {
      name: division.name,
      code: division.code,
      description: division.description,
    }
  }
}
