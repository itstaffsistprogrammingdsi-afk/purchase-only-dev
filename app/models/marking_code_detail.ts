import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import MarkingCode from '#models/marking_code'
import PurchaseDetail from '#models/purchase_detail'
import Product from '#models/product'

export default class MarkingCodeDetail extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare markingCodeId: string

  @column()
  declare purchaseDetailId: string

  @column()
  declare lineNo: number

  @column()
  declare qty: number | null

  @column()
  declare totalCbm: string | null

  @column()
  declare productId: string | null

  @column()
  declare supplierId: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => MarkingCode, { foreignKey: 'markingCodeId' })
  declare markingCode: BelongsTo<typeof MarkingCode>

  @belongsTo(() => PurchaseDetail, { foreignKey: 'purchaseDetailId' })
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>
}
