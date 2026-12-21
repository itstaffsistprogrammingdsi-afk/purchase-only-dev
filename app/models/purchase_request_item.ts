import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseRequest from '#models/purchase_request'
import Product from '#models/product'
import PurchaseDetail from '#models/purchase_detail'
import ProductVariant from '#models/product_variant'

export default class PurchaseRequestItem extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseRequestId: string

  @column()
  declare productId: string

  @column()
  declare variantId: string | null

  @column()
  declare requestedQty: string

  @column()
  declare approvedQty: string

  @column()
  declare fulfilledQty: string

  /**
   * Schema typo is intentional and must be preserved for compatibility.
   */
  @column()
  declare fullfilledByPurchaseDetailId: string | null

  @column()
  declare notes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseRequest, { foreignKey: 'purchaseRequestId' })
  declare purchaseRequest: BelongsTo<typeof PurchaseRequest>

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>

  @belongsTo(() => ProductVariant, { foreignKey: 'variantId' })
  declare variant: BelongsTo<typeof ProductVariant>

  @belongsTo(() => PurchaseDetail, { foreignKey: 'fullfilledByPurchaseDetailId' })
  declare fulfilledByPurchaseDetail: BelongsTo<typeof PurchaseDetail>
}
