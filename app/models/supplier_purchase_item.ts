import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import SupplierPurchase from '#models/supplier_purchase'
import Product from '#models/product'
import Warehouse from '#models/warehouse'
import Division from '#models/division'
import PurchaseRequestItem from '#models/purchase_request_item'

export default class SupplierPurchaseItem extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare supplierPurchaseId: string

  @column()
  declare productId: string

  @column()
  declare qty: number

  @column()
  declare pricePerUnit: string

  @column()
  declare targetWarehouseId: string | null

  @column()
  declare targetDivisionId: string | null

  @column()
  declare purchaseRequestItemId: string | null

  @column()
  declare notes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => SupplierPurchase, { foreignKey: 'supplierPurchaseId' })
  declare supplierPurchase: BelongsTo<typeof SupplierPurchase>

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>

  @belongsTo(() => Warehouse, { foreignKey: 'targetWarehouseId' })
  declare targetWarehouse: BelongsTo<typeof Warehouse>

  @belongsTo(() => Division, { foreignKey: 'targetDivisionId' })
  declare targetDivision: BelongsTo<typeof Division>

  @belongsTo(() => PurchaseRequestItem, { foreignKey: 'purchaseRequestItemId' })
  declare purchaseRequestItem: BelongsTo<typeof PurchaseRequestItem>
}
