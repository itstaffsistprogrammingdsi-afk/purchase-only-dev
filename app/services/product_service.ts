import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

export class ProductError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

type ProductInput = {
  name: string
  code?: string
  tradeName?: string
  description?: string
  categoryId?: string
  typeId?: string
  unitId?: string
  shape?: 'box' | 'cylinder' | 'sphere' | 'irregular'
  color?: string
  basePrice?: number
  variantName?: string
  variantCode?: string
}

export default class ProductService {
  static async create(actor: User, input: ProductInput) {
    return db.transaction(async (trx) => {
      const code = await this.resolveCode(input.code, input.name, trx)
      await this.assertReferences(input, trx)
      const id = crypto.randomUUID()
      const now = new Date()

      const [product] = await trx
        .table('products')
        .insert({
          id,
          name: input.name,
          code,
          trade_name: input.tradeName ?? null,
          description: input.description ?? null,
          category_id: input.categoryId ?? null,
          type_id: input.typeId ?? null,
          unit_id: input.unitId ?? null,
          shape: input.shape ?? null,
          color: input.color ?? null,
          base_price: input.basePrice ?? 0,
          created_at: now,
          updated_at: now,
        })
        .returning('*')

      let variant = null
      if (input.variantName) {
        variant = await this.createVariantRow(trx, id, input.variantName, input.variantCode)
      }

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'product.created',
          resourceType: 'product',
          resourceId: id,
          newValues: { code, name: input.name, variantId: variant?.id ?? null },
        },
        trx
      )

      return { ...product, variant }
    })
  }

  static async createVariant(actor: User, productId: string, name: string, code?: string) {
    return db.transaction(async (trx) => {
      const product = await trx.from('products').where('id', productId).select('id').first()
      if (!product) throw new ProductError('Produk tidak ditemukan', 404)
      const variant = await this.createVariantRow(trx, productId, name, code)
      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'product_variant.created',
          resourceType: 'product_variant',
          resourceId: variant.id,
          newValues: { productId, name, code: variant.code },
        },
        trx
      )
      return variant
    })
  }

  private static async createVariantRow(
    trx: QueryClientContract,
    productId: string,
    name: string,
    code?: string
  ) {
    const cleanName = name.trim()
    const existing = await trx
      .from('product_variants')
      .where('product_id', productId)
      .whereRaw('lower(name) = ?', [cleanName.toLowerCase()])
      .first()
    if (existing) throw new ProductError(`Varian "${cleanName}" sudah ada`, 409)

    const cleanCode = code?.trim() || null
    if (cleanCode) {
      const duplicateCode = await trx
        .from('product_variants')
        .where('product_id', productId)
        .whereRaw('lower(code) = ?', [cleanCode.toLowerCase()])
        .first()
      if (duplicateCode) throw new ProductError(`Kode varian "${cleanCode}" sudah dipakai`, 409)
    }

    const [variant] = await trx
      .table('product_variants')
      .insert({
        id: crypto.randomUUID(),
        product_id: productId,
        name: cleanName,
        code: cleanCode,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*')
    return variant
  }

  private static async resolveCode(
    code: string | undefined,
    name: string,
    trx: QueryClientContract
  ) {
    const requested = code?.trim()
    if (requested) {
      const existing = await trx
        .from('products')
        .whereRaw('lower(code) = ?', [requested.toLowerCase()])
        .first()
      if (existing) throw new ProductError(`Kode produk "${requested}" sudah dipakai`, 409)
      return requested
    }

    const base = `SKU-${
      name
        .replace(/[^a-z0-9]+/gi, '')
        .slice(0, 12)
        .toUpperCase() || 'NEW'
    }`
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`
      const existing = await trx.from('products').where('code', candidate).first()
      if (!existing) return candidate
    }
    throw new ProductError('Gagal membuat kode SKU otomatis', 500)
  }

  private static async assertReferences(input: ProductInput, trx: QueryClientContract) {
    const references = [
      ['category_id', input.categoryId, 'Kategori'],
      ['type_id', input.typeId, 'Tipe produk'],
      ['unit_id', input.unitId, 'Satuan'],
    ] as const
    const tables = {
      category_id: 'product_categories',
      type_id: 'product_types',
      unit_id: 'product_units',
    } as const
    for (const [field, id, label] of references) {
      if (!id) continue
      const row = await trx.from(tables[field]).where('id', id).first()
      if (!row) throw new ProductError(`${label} tidak ditemukan`, 422)
    }
  }
}
