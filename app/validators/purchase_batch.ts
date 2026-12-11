import vine from '@vinejs/vine'
import { PurchaseType } from '#types/enums'

export const createPurchaseBatchValidator = vine.create({
  batchNumber: vine.string().trim().minLength(1).maxLength(120).optional(),
  purchaseType: vine.enum(Object.values(PurchaseType)),
  countries: vine
    .array(vine.string().trim().fixedLength(3))
    .minLength(1)
    .optional()
    .requiredWhen('purchaseType', '=', PurchaseType.import),
  departureDate: vine.string().trim().optional(),
  exchangeRate: vine.number().positive().optional(),
  targetCbm: vine.number().min(0).optional(),
})
