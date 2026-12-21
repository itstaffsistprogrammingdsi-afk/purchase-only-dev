import vine from '@vinejs/vine'
import { PurchaseType } from '#types/enums'

const header = {
  purchaseBatchId: vine.string().uuid().optional(),
  purchaseType: vine.enum(Object.values(PurchaseType)).optional(),
  supplierId: vine.string().uuid(),
  supplierInvoiceNumber: vine.string().trim().maxLength(120).optional(),
  invoiceDate: vine.string().trim().optional(),
  currency: vine.string().trim().fixedLength(3),
  exchangeRate: vine.number().positive(),
  dueDate: vine.string().trim().optional(),
  notes: vine.string().trim().maxLength(2000).optional(),
}

export const createSupplierPurchaseValidator = vine.create(header)
export const updateSupplierPurchaseValidator = vine.create(header)

export const supplierPurchaseItemValidator = vine.create({
  productId: vine.string().uuid(),
  variantId: vine.string().uuid().optional(),
  qty: vine.number().positive().withoutDecimals(),
  pricePerUnit: vine.number().min(0),
  targetWarehouseId: vine.string().uuid(),
  targetDivisionId: vine.string().uuid(),
  purchaseRequestItemId: vine.string().uuid().optional(),
  notes: vine.string().trim().maxLength(1000).optional(),
})
