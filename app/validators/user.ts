import vine from '@vinejs/vine'

export const loginValidator = vine.create({
  username: vine.string().trim().minLength(1),
  password: vine.string(),
})
