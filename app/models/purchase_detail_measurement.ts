import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseDetail from '#models/purchase_detail'
import User from '#models/user'

export default class PurchaseDetailMeasurement extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseDetailId: string

  @column()
  declare lengthMm: string | null

  @column()
  declare widthMm: string | null

  @column()
  declare heightMm: string | null

  @column()
  declare diameterMm: string | null

  @column()
  declare cbmPerUnit: string | null

  @column()
  declare method: string

  @column()
  declare source: string

  @column()
  declare measuredBy: string | null

  @column.dateTime()
  declare measuredAt: DateTime | null

  @column()
  declare notes: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseDetail, { foreignKey: 'purchaseDetailId' })
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>

  @belongsTo(() => User, { foreignKey: 'measuredBy' })
  declare measuredByUser: BelongsTo<typeof User>
}
