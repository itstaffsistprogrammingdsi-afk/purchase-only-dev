import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Purchase from '#models/purchase'
import Supplier from '#models/supplier'
import User from '#models/user'
import MarkingCodeDetail from '#models/marking_code_detail'

export default class MarkingCode extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare code: string

  @column()
  declare purchaseId: string | null

  @column()
  declare supplierId: string | null

  @column()
  declare prefix: string

  @column()
  declare segment1: string

  @column()
  declare segment2: string | null

  @column()
  declare segment3: string | null

  @column()
  declare segment4: string | null

  @column()
  declare shipmentMethod: string

  @column()
  declare supplierCode: string

  @column()
  declare runningNumber: number

  @column()
  declare totalCbm: string | null

  @column()
  declare cartonQty: number | null

  @column()
  declare codeParts: Record<string, unknown> | null

  @column()
  declare downloadCount: number | null

  @column.dateTime()
  declare lastDownloadedAt: DateTime | null

  @column()
  declare createdBy: string | null

  @column()
  declare cityCode: string | null

  @column()
  declare purchaseBatch: string | null

  @column.date()
  declare purchaseDate: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Purchase, { foreignKey: 'purchaseId' })
  declare purchase: BelongsTo<typeof Purchase>

  @belongsTo(() => Supplier, { foreignKey: 'supplierId' })
  declare supplier: BelongsTo<typeof Supplier>

  @belongsTo(() => User, { foreignKey: 'createdBy' })
  declare creator: BelongsTo<typeof User>

  @hasMany(() => MarkingCodeDetail, { foreignKey: 'markingCodeId' })
  declare details: HasMany<typeof MarkingCodeDetail>
}
