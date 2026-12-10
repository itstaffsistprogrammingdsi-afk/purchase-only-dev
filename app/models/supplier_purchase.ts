import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import PurchaseBatch from '#models/purchase_batch'
import Supplier from '#models/supplier'
import PurchaseDetail from '#models/purchase_detail'
import PurchasePayment from '#models/purchase_payment'
import SupplierPurchaseAttachment from '#models/supplier_purchase_attachment'
import SupplierPurchaseItem from '#models/supplier_purchase_item'
import { PurchaseType, SupplierPurchaseStatus, SupplierPurchaseWorkflowStatus } from '#types/enums'

export default class SupplierPurchase extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  @column()
  declare internalNumber: string

  @column()
  declare purchaseType: PurchaseType

  @column()
  declare purchaseBatchId: string | null

  @column()
  declare supplierId: string

  @column()
  declare supplierInvoiceNumber: string | null

  @column.date()
  declare invoiceDate: DateTime | null

  @column()
  declare currency: string

  @column()
  declare exchangeRate: string | null

  @column.date()
  declare dueDate: DateTime | null

  @column()
  declare status: SupplierPurchaseStatus

  /**
   * Added by a migration that is present in the database but not in the
   * warehouse repository. Must stay consistent with `status` for the inbound flow.
   */
  @column()
  declare workflowStatus: SupplierPurchaseWorkflowStatus

  @column()
  declare totalAmount: string

  @column()
  declare totalPaid: string

  @column.dateTime()
  declare finalizedAt: DateTime | null

  @column()
  declare additionalNote: string | null

  @column()
  declare inputMethod: string

  @column.dateTime()
  declare reviewedAt: DateTime | null

  @column.dateTime()
  declare approvedAt: DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => PurchaseBatch, { foreignKey: 'purchaseBatchId' })
  declare batch: BelongsTo<typeof PurchaseBatch>

  @belongsTo(() => Supplier, { foreignKey: 'supplierId' })
  declare supplier: BelongsTo<typeof Supplier>

  @hasMany(() => PurchaseDetail, { foreignKey: 'supplierPurchaseId' })
  declare details: HasMany<typeof PurchaseDetail>

  @hasMany(() => PurchasePayment, { foreignKey: 'supplierPurchaseId' })
  declare payments: HasMany<typeof PurchasePayment>

  @hasMany(() => SupplierPurchaseAttachment, { foreignKey: 'supplierPurchaseId' })
  declare attachments: HasMany<typeof SupplierPurchaseAttachment>

  @hasMany(() => SupplierPurchaseItem, { foreignKey: 'supplierPurchaseId' })
  declare draftItems: HasMany<typeof SupplierPurchaseItem>
}
