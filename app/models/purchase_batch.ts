import { DateTime } from 'luxon'
import { BaseModel, column, hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'
import SupplierPurchase from '#models/supplier_purchase'
import Purchase from '#models/purchase'
import { PurchaseType } from '#types/enums'

export default class PurchaseBatch extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare batchNumber: string

  @column()
  declare purchaseType: PurchaseType

  @column()
  declare country: string | null

  @column()
  declare countries: string[] | null

  @column.date()
  declare departureDate: DateTime | null

  @column()
  declare exchangeRate: string | null

  @column()
  declare targetCbm: string

  @column()
  declare grandTotalCbm: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @hasMany(() => SupplierPurchase, { foreignKey: 'purchaseBatchId' })
  declare supplierPurchases: HasMany<typeof SupplierPurchase>

  /**
   * Compatibility mirror. Its primary key must always equal this batch id.
   */
  @hasMany(() => Purchase, { foreignKey: 'id', localKey: 'id' })
  declare compatibilityPurchase: HasMany<typeof Purchase>
}
