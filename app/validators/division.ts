import vine from '@vinejs/vine'

const divisionFields = {
  name: vine.string().trim().minLength(1).maxLength(255),
  code: vine.string().trim().minLength(1).maxLength(255),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
}

export const createDivisionValidator = vine.create(divisionFields)

export const updateDivisionValidator = vine.create(divisionFields)
