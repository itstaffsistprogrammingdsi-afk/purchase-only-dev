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

export const createProductFromRequestValidator = vine.create({
  code: vine.string().trim().minLength(1).maxLength(120),
  name: vine.string().trim().maxLength(255).optional(),
  categoryId: vine.string().uuid(),
  typeId: vine.string().uuid().optional(),
  unitId: vine.string().uuid().optional(),
  cbmPerUnit: vine.number().min(0).optional(),
  shape: vine.enum(['box', 'cylinder', 'sphere', 'irregular']).optional(),
  lengthCm: vine.number().min(0).optional(),
  widthCm: vine.number().min(0).optional(),
  heightCm: vine.number().min(0).optional(),
  diameterCm: vine.number().min(0).optional(),
  tradeName: vine.string().trim().maxLength(255).optional(),
  description: vine.string().trim().maxLength(5000).optional(),
  notes: vine.string().trim().maxLength(2000).optional(),
})
