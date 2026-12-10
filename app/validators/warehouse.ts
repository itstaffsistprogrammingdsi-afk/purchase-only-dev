import vine from '@vinejs/vine'
import { WarehouseType } from '#types/enums'

const warehouseFields = {
  name: vine.string().trim().minLength(1).maxLength(255),
  code: vine.string().trim().minLength(1).maxLength(255),
  type: vine.enum(Object.values(WarehouseType)),
  location: vine.string().trim().maxLength(255).nullable().optional(),
  description: vine.string().trim().maxLength(2000).nullable().optional(),
}

export const createWarehouseValidator = vine.create(warehouseFields)

export const updateWarehouseValidator = vine.create(warehouseFields)
