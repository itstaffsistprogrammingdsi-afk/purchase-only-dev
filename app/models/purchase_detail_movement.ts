import { DateTime } from 'luxon'
import { BaseModel, belongsTo, column } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import Location from '#models/location'
import PurchaseDetail from '#models/purchase_detail'
import User from '#models/user'

export default class PurchaseDetailMovement extends BaseModel {
  static table = 'purchase_detail_movements'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseDetailId: string

  @column()
  declare locationId: string

  @column.date()
  declare date: DateTime | null

  @column()
  declare createdBy: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @belongsTo(() => PurchaseDetail)
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>

  @belongsTo(() => Location)
  declare location: BelongsTo<typeof Location>

  @belongsTo(() => User, { foreignKey: 'createdBy' })
  declare createdByUser: BelongsTo<typeof User>
}
