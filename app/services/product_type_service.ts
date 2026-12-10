import db from '@adonisjs/lucid/services/db'
import ProductType from '#models/product_type'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

export class ProductTypeError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type ProductTypeInput = {
  name: string
  code: string
  description?: string | null
}

export default class ProductTypeService {
  static async create(actor: User, input: ProductTypeInput) {
    await this.assertUniqueCode(input.code)

    return db.transaction(async (trx) => {
      const productType = await ProductType.create(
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
          action: 'product_type.created',
          resourceType: 'product_type',
          resourceId: productType.id,
          newValues: this.auditValues(productType),
        },
        trx
      )

      return productType
    })
  }

  static async update(actor: User, productTypeId: string, input: ProductTypeInput) {
    const existing = await ProductType.find(productTypeId)
    if (!existing) throw new ProductTypeError('Tipe produk tidak ditemukan', 404)

    await this.assertUniqueCode(input.code, productTypeId)

    return db.transaction(async (trx) => {
      await ProductType.query({ client: trx })
        .where('id', productTypeId)
        .update({
          name: input.name,
          code: input.code,
          description: input.description ?? null,
        })

      const updated = await ProductType.query({ client: trx })
        .where('id', productTypeId)
        .firstOrFail()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'product_type.updated',
          resourceType: 'product_type',
          resourceId: productTypeId,
          oldValues: this.auditValues(existing),
          newValues: this.auditValues(updated),
        },
        trx
      )

      return updated
    })
  }

  static async destroy(actor: User, productTypeId: string) {
    const existing = await ProductType.find(productTypeId)
    if (!existing) throw new ProductTypeError('Tipe produk tidak ditemukan', 404)

    const usage = await this.usage(productTypeId)
    if (usage > 0) {
      throw new ProductTypeError(
        `Tipe produk masih dipakai oleh ${usage} produk dan tidak bisa dihapus`,
        409
      )
    }

    await db.transaction(async (trx) => {
      await ProductType.query({ client: trx }).where('id', productTypeId).delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'product_type.deleted',
          resourceType: 'product_type',
          resourceId: productTypeId,
          oldValues: this.auditValues(existing),
        },
        trx
      )
    })
  }

  private static async assertUniqueCode(code: string, exceptId?: string) {
    const query = db.from('product_types').whereILike('code', code)
    if (exceptId) query.whereNot('id', exceptId)

    if (await query.first()) {
      throw new ProductTypeError(`Kode tipe produk "${code}" sudah dipakai`, 409)
    }
  }

  private static async usage(productTypeId: string) {
    const products = await db.from('products').where('type_id', productTypeId).count('* as total')
    return Number(products[0].total)
  }

  private static auditValues(productType: ProductType) {
    return {
      name: productType.name,
      code: productType.code,
      description: productType.description,
    }
  }
}
