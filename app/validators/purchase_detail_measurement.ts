import vine from '@vinejs/vine'

export const purchaseDetailMeasurementValidator = vine.create({
  shape: vine.enum(['box', 'cylinder', 'sphere', 'irregular']).optional(),
  lengthMm: vine.number().positive().max(500000).optional(),
  widthMm: vine.number().positive().max(500000).optional(),
  heightMm: vine.number().positive().max(500000).optional(),
  diameterMm: vine.number().positive().max(500000).optional(),
  cbmPerUnit: vine.number().positive().optional(),
  notes: vine.string().trim().maxLength(2000).optional(),
  source: vine.enum(['warehouse', 'web_photo']).optional(),
})
