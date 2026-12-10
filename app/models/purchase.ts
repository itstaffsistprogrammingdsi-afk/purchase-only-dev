import { DateTime } from 'luxon'
import { BaseModel, column, hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import PurchaseDetail from '#models/purchase_detail'
import { PurchaseType } from '#types/enums'

/**
 * Legacy compatibility row read by the existing inbound flow. Purchase App
 * writes it only through the compatibility bridge service.
 */
export default class Purchase extends BaseModel {
  static table = 'purchases'

  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseNumber: string

  @column()
  declare purchaseType: PurchaseType

  @column()
  declare country: string | null

  @column()
  declare batchNumber: string | null

  @column()
  declare grandTotalCbm: string

  @column()
  declare targetCbm: string

  @column()
  declare exchangeRate: string | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => PurchaseDetail, { foreignKey: 'purchaseId' })
  declare details: HasMany<typeof PurchaseDetail>
}
