import { DateTime } from 'luxon'
import { column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import ReadOnlyModel from '#models/read_only_model'
import Product from '#models/product'
import SupplierPurchaseItem from '#models/supplier_purchase_item'
import PurchaseDetail from '#models/purchase_detail'

export default class ProductVariant extends ReadOnlyModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare productId: string

  @column()
  declare name: string

  @column()
  declare code: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>

  @hasMany(() => SupplierPurchaseItem, { foreignKey: 'variantId' })
  declare supplierPurchaseItems: HasMany<typeof SupplierPurchaseItem>

  @hasMany(() => PurchaseDetail, { foreignKey: 'variantId' })
  declare purchaseDetails: HasMany<typeof PurchaseDetail>
}
