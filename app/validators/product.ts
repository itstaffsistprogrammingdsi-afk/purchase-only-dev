import vine from '@vinejs/vine'

export const createProductValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(255),
  code: vine.string().trim().maxLength(255).optional(),
  tradeName: vine.string().trim().maxLength(255).optional(),
  description: vine.string().trim().maxLength(5000).optional(),
  categoryId: vine.string().uuid().optional(),
  typeId: vine.string().uuid().optional(),
  unitId: vine.string().uuid().optional(),
  shape: vine.enum(['box', 'cylinder', 'sphere', 'irregular']).optional(),
  color: vine.string().trim().maxLength(255).optional(),
  basePrice: vine.number().min(0).optional(),
  variantName: vine.string().trim().maxLength(120).optional(),
  variantCode: vine.string().trim().maxLength(120).optional(),
})

export const createProductVariantValidator = vine.create({
  name: vine.string().trim().minLength(1).maxLength(120),
  code: vine.string().trim().maxLength(120).optional(),
})
