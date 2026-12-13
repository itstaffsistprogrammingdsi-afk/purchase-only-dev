import vine from '@vinejs/vine'

export const createSupplierValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(255),
  code: vine.string().trim().maxLength(255).optional(),
  city: vine.string().trim().maxLength(255).optional(),
})
