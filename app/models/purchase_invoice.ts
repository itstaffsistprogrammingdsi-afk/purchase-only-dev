import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Purchase from '#models/purchase'
import Supplier from '#models/supplier'
import PurchaseInvoiceDetail from '#models/purchase_invoice_detail'
import { PurchaseInvoiceType } from '#types/enums'

export default class PurchaseInvoice extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare purchaseId: string

  @column()
  declare type: PurchaseInvoiceType

  @column()
  declare invoiceNumber: string

  @column.date()
  declare invoiceDate: DateTime | null

  @column()
  declare isActive: boolean

  @column()
  declare supplierId: string | null

  @column()
  declare currency: string | null

  @column()
  declare exchangeRate: string | null

  @column()
  declare grandTotalCbm: string

  @column()
  declare totalAmount: string

  @column.date()
  declare dueDate: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @belongsTo(() => Purchase, { foreignKey: 'purchaseId' })
  declare purchase: BelongsTo<typeof Purchase>

  @belongsTo(() => Supplier, { foreignKey: 'supplierId' })
  declare supplier: BelongsTo<typeof Supplier>

  @hasMany(() => PurchaseInvoiceDetail, { foreignKey: 'purchaseInvoiceId' })
  declare details: HasMany<typeof PurchaseInvoiceDetail>
}
