import { DateTime } from 'luxon'
import { BaseModel, column, belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'
import Product from '#models/product'
import Supplier from '#models/supplier'
import Warehouse from '#models/warehouse'
import Division from '#models/division'
import Purchase from '#models/purchase'
import SupplierPurchase from '#models/supplier_purchase'
import PurchaseDetailComponent from '#models/purchase_detail_component'
import PurchaseDetailMovement from '#models/purchase_detail_movement'
import MarkingCodeDetail from '#models/marking_code_detail'
import ProductVariant from '#models/product_variant'
import PurchaseDetailMeasurement from '#models/purchase_detail_measurement'

export default class PurchaseDetail extends BaseModel {
  @column({ isPrimary: true })
  declare id: string

  /**
   * Compatibility foreign key to `purchases.id`. Nullable in the shared schema
   * only because legacy rows predate the canonical refactor.
   */
  @column()
  declare purchaseId: string | null

  @column()
  declare supplierPurchaseId: string | null

  @column()
  declare productId: string

  @column()
  declare variantId: string | null

  @column()
  declare variantName: string | null

  @column()
  declare variantCode: string | null

  @column()
  declare qty: number

  @column()
  declare responsiblePersonId: string | null

  @column()
  declare targetWarehouseId: string | null

  @column()
  declare targetDivisionId: string | null

  @column()
  declare supplierId: string | null

  @column()
  declare currency: string | null

  @column()
  declare pricePerUnit: string | null

  @column()
  declare totalUnitPrice: string | null

  @column()
  declare mouldPrice: string | null

  @column()
  declare mouldQty: number | null

  @column()
  declare totalMouldPrice: string | null

  @column()
  declare discount: string | null

  @column()
  declare shippingCost: string | null

  @column()
  declare totalPrice: string | null

  @column()
  declare forwarderId: string | null

  @column()
  declare invoiceNumber: string | null

  @column()
  declare paymentNumber: string | null

  @column()
  declare code: string | null

  @column()
  declare purchaseDetailNumber: number | null

  @column()
  declare cbmPerUnit: string

  @column()
  declare totalCbm: string

  @column()
  declare exchangeRate: string | null

  @column()
  declare measurementStatus: 'pending' | 'completed' | 'not_required'

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime

  @belongsTo(() => Purchase, { foreignKey: 'purchaseId' })
  declare purchase: BelongsTo<typeof Purchase>

  @belongsTo(() => SupplierPurchase, { foreignKey: 'supplierPurchaseId' })
  declare supplierPurchase: BelongsTo<typeof SupplierPurchase>

  @belongsTo(() => Product, { foreignKey: 'productId' })
  declare product: BelongsTo<typeof Product>

  @belongsTo(() => Supplier, { foreignKey: 'supplierId' })
  declare supplier: BelongsTo<typeof Supplier>

  @belongsTo(() => Warehouse, { foreignKey: 'targetWarehouseId' })
  declare targetWarehouse: BelongsTo<typeof Warehouse>

  @belongsTo(() => Division, { foreignKey: 'targetDivisionId' })
  declare targetDivision: BelongsTo<typeof Division>

  @hasMany(() => PurchaseDetailComponent, { foreignKey: 'purchaseDetailId' })
  declare components: HasMany<typeof PurchaseDetailComponent>

  @hasMany(() => PurchaseDetailMovement, { foreignKey: 'purchaseDetailId' })
  declare movements: HasMany<typeof PurchaseDetailMovement>

  @hasMany(() => MarkingCodeDetail, { foreignKey: 'purchaseDetailId' })
  declare markingCodeDetails: HasMany<typeof MarkingCodeDetail>

  @belongsTo(() => ProductVariant, { foreignKey: 'variantId' })
  declare variant: BelongsTo<typeof ProductVariant>

  @hasMany(() => PurchaseDetailMeasurement, { foreignKey: 'purchaseDetailId' })
  declare measurements: HasMany<typeof PurchaseDetailMeasurement>
}
