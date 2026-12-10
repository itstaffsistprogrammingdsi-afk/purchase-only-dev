import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseDetail from '#models/purchase_detail'

export default class PurchaseDetailComponent extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseDetailId: string

  @column()
  declare productComponentId: string | null

  @column()
  declare componentCode: string

  @column()
  declare componentName: string

  @column()
  declare quantityPerUnit: string

  @column()
  declare expectedQty: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseDetail, { foreignKey: 'purchaseDetailId' })
  declare purchaseDetail: BelongsTo<typeof PurchaseDetail>
}
