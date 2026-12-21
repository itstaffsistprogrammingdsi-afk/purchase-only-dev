import vine from '@vinejs/vine'

const item = vine.object({
  productId: vine.string().uuid(),
  variantId: vine.string().uuid().optional(),
  requestedQty: vine.number().positive(),
  notes: vine.string().trim().maxLength(1000).optional(),
})

export const createPurchaseRequestValidator = vine.create({
  requesterWarehouseId: vine.string().uuid(),
  sourceWarehouseId: vine.string().uuid(),
  requesterDivisionId: vine.string().uuid(),
  notes: vine.string().trim().maxLength(2000).optional(),
  items: vine.array(item).minLength(1),
})

export const updatePurchaseRequestValidator = vine.create({
  requesterWarehouseId: vine.string().uuid(),
  sourceWarehouseId: vine.string().uuid(),
  requesterDivisionId: vine.string().uuid(),
  notes: vine.string().trim().maxLength(2000).optional(),
  items: vine.array(item).minLength(1),
})

export const approvePurchaseRequestValidator = vine.create({
  items: vine
    .array(
      vine.object({
        id: vine.string().uuid(),
        approvedQty: vine.number().min(0),
      })
    )
    .minLength(1)
    .optional(),
})

export const rejectPurchaseRequestValidator = vine.create({
  notes: vine.string().trim().minLength(1).maxLength(2000),
})
