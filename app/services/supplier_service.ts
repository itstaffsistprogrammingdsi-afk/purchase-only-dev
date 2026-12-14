import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

export class SupplierError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type SupplierInput = {
  name: string
  code?: string
  city?: string
  address?: string
  currency?: string
}

const supplierColumns = ['id', 'code', 'name', 'city', 'currency'] as const

export default class SupplierService {
  /**
   * Supplier is the only existing master table Purchase App writes to, because
   * purchasing staff must record a new shop immediately. Other master tables
   * stay read-only and go through master data requests.
   */
  static async create(actor: User, input: SupplierInput, client?: QueryClientContract) {
    const run = async (trx: QueryClientContract) => {
      const code = await this.resolveCode(input.code, trx)
      const now = new Date()

      const [supplier] = await trx
        .table('suppliers')
        .insert({
          name: input.name,
          code,
          city: input.city || null,
          address: input.address || null,
          currency: input.currency ? input.currency.toUpperCase() : null,
          created_at: now,
          updated_at: now,
        })
        .returning([...supplierColumns])

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'supplier.created',
          resourceType: 'supplier',
          resourceId: supplier.id,
          newValues: { name: supplier.name, code: supplier.code, city: supplier.city },
        },
        trx
      )

      return supplier
    }

    if (client) return run(client)
    return db.transaction(run)
  }

  private static async resolveCode(code: string | undefined, trx: QueryClientContract) {
    if (code) {
      const existing = await trx
        .from('suppliers')
        .whereRaw('lower(code) = ?', [code.toLowerCase()])
        .first()

      if (existing) throw new SupplierError(`Kode supplier "${code}" sudah dipakai`, 409)
      return code
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const generated = `SUP-${crypto.randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}`
      const existing = await trx.from('suppliers').where('code', generated).first()
      if (!existing) return generated
    }

    throw new SupplierError('Gagal membuat kode supplier otomatis', 500)
  }
}
