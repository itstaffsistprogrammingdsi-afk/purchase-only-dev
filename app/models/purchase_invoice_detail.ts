import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseInvoice from '#models/purchase_invoice'
import Product from '#models/product'
import PurchaseDetail from '#models/purchase_detail'

export default class PurchaseInvoiceDetail extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseInvoiceId: string

  @column()
  declare productId: string

  @column()
  declare qty: number

  @column()
  declare pricePerUnit: string | null

  @column()
  declare totalUnitPrice: string | null

  @column()
  declare mouldPrice: string | null

  @column()
  declare mouldQty: number | null

  @column()
  declare totalMouldPrice: string | null

  @column()
  declare discount: string | null

  @column()
  declare shippingCost: string | null

  @column()
  declare totalPrice: string | null

  @column()
  declare cbmPerUnit: string

  @column()
  declare totalCbm: string

  @column()
  declare purchaseDetailId: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseInvoice, { foreignKey: 'purchaseInvoiceId' })
  declare invoice: BelongsTo<typeof PurchaseInvoice>

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>

  @belongsTo(() => PurchaseDetail, { foreignKey: 'purchaseDetailId' })
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>
}
