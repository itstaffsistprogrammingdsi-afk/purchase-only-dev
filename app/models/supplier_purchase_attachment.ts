import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import SupplierPurchase from '#models/supplier_purchase'

export default class SupplierPurchaseAttachment extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare supplierPurchaseId: string

  @column()
  declare name: string

  @column()
  declare path: string

  @column()
  declare mimeType: string | null

  @column()
  declare size: number

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => SupplierPurchase, { foreignKey: 'supplierPurchaseId' })
  declare supplierPurchase: BelongsTo<typeof SupplierPurchase>
}
