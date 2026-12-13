import vine from '@vinejs/vine'

const dateOnly = vine
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/)

export const createMovementValidator = vine.create({
  purchaseDetailId: vine.string().uuid(),
  locationId: vine.string().uuid(),
  date: dateOnly,
})

export const updateMovementValidator = vine.create({
  locationId: vine.string().uuid(),
  date: dateOnly,
  keepImageIds: vine.string().optional(),
})
