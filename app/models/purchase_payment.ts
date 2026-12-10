import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo } from '@adonisjs/lucid/orm'
import type { BelongsTo } from '@adonisjs/lucid/types/relations'
import PurchaseInvoice from '#models/purchase_invoice'
import SupplierPurchase from '#models/supplier_purchase'
import { PaymentMethod } from '#types/enums'

export default class PurchasePayment extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare paymentNumber: string

  @column()
  declare purchaseInvoiceId: string | null

  @column()
  declare supplierPurchaseId: string | null

  @column.date()
  declare paymentDate: DateTime

  @column()
  declare method: PaymentMethod

  @column()
  declare fromAccountId: string | null

  @column()
  declare toAccountId: string | null

  @column()
  declare currency: string

  @column()
  declare exchangeRate: string | null

  @column()
  declare amount: string

  @column()
  declare baseAmount: string | null

  @column()
  declare notes: string | null

  @column.dateTime()
  declare createdAt: DateTime

  @belongsTo(() => PurchaseInvoice, { foreignKey: 'purchaseInvoiceId' })
  declare invoice: BelongsTo<typeof PurchaseInvoice>

  @belongsTo(() => SupplierPurchase, { foreignKey: 'supplierPurchaseId' })
  declare supplierPurchase: BelongsTo<typeof SupplierPurchase>
}
