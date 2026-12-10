import vine from '@vinejs/vine'

const unitFields = {
  name: vine.string().trim().minLength(1).maxLength(255),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
}

export const createUnitValidator = vine.create(unitFields)

export const updateUnitValidator = vine.create(unitFields)
