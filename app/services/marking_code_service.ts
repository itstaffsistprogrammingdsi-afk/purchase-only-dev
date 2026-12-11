import { DateTime } from 'luxon'

export const MARKING_CODE_CITY_CODES = ['GZ', 'YW'] as const
export const MARKING_CODE_SHIPMENT_METHODS = ['AIR', 'SEA'] as const
export const MARKING_CODE_TIMEZONE = 'Asia/Jakarta'

export type MarkingCodeCityCode = (typeof MARKING_CODE_CITY_CODES)[number]
export type MarkingCodeShipmentMethod = (typeof MARKING_CODE_SHIPMENT_METHODS)[number]

type FormatMarkingCodeInput = {
  cityCode: MarkingCodeCityCode
  purchaseBatch: string
  purchaseDate: DateTime
  shipmentMethod: MarkingCodeShipmentMethod
  runningNumber: number
}

export function sanitizePurchaseBatch(batchNumber: string) {
  return batchNumber.trim().replaceAll('/', '-')
}

export function markingCodePurchaseDate(createdAt: DateTime) {
  return createdAt.setZone(MARKING_CODE_TIMEZONE).startOf('day')
}

export function formatMarkingCode({
  cityCode,
  purchaseBatch,
  purchaseDate,
  shipmentMethod,
  runningNumber,
}: FormatMarkingCodeInput) {
  return [
    cityCode,
    sanitizePurchaseBatch(purchaseBatch),
    'LUMINA',
    purchaseDate.toFormat('ddLLyyyy'),
    shipmentMethod,
    String(runningNumber).padStart(3, '0'),
  ].join('/')
}
