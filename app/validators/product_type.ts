import vine from '@vinejs/vine'

const productTypeFields = {
  name: vine.string().trim().minLength(1).maxLength(255),
  code: vine.string().trim().minLength(1).maxLength(255),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
}

export const createProductTypeValidator = vine.create(productTypeFields)

export const updateProductTypeValidator = vine.create(productTypeFields)
