import vine from '@vinejs/vine'
import { MasterDataRequestType } from '#types/enums'

export const createMasterDataRequestValidator = vine.create({
  requestType: vine.enum(Object.values(MasterDataRequestType)),
  payload: vine.object({}).allowUnknownProperties(),
  notes: vine.string().trim().maxLength(2000).optional(),
})

export const rejectMasterDataRequestValidator = vine.create({
  notes: vine.string().trim().minLength(1).maxLength(2000),
})

export const approveMasterDataRequestValidator = vine.create({
  notes: vine.string().trim().maxLength(2000).optional(),
})

export const fulfillMasterDataRequestValidator = vine.create({
  resolvedMasterId: vine.string().uuid(),
  notes: vine.string().trim().maxLength(2000).optional(),
})
