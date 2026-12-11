import db from '@adonisjs/lucid/services/db'
import type { DateTime } from 'luxon'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import MarkingCode from '#models/marking_code'
import MarkingCodeDetail from '#models/marking_code_detail'
import PurchaseBatch from '#models/purchase_batch'
import PurchaseDetail from '#models/purchase_detail'
import SupplierPurchase from '#models/supplier_purchase'
import PurchaseAuditService from '#services/purchase_audit_service'
import { SupplierPurchaseStatus } from '#types/enums'
import type User from '#models/user'

export const MARKING_CODE_CITY_CODES = ['GZ', 'YW'] as const
export const MARKING_CODE_SHIPMENT_METHODS = ['AIR', 'SEA'] as const
export const MARKING_CODE_TIMEZONE = 'Asia/Jakarta'

export type MarkingCodeCityCode = (typeof MARKING_CODE_CITY_CODES)[number]
export type MarkingCodeShipmentMethod = (typeof MARKING_CODE_SHIPMENT_METHODS)[number]

export type CreateMarkingCodeInput = {
  cityCode: MarkingCodeCityCode
  shipmentMethod: MarkingCodeShipmentMethod
  purchaseDetailIds: string[]
  cartonQty?: number
}

type FormatMarkingCodeInput = {
  cityCode: MarkingCodeCityCode
  purchaseBatch: string
  purchaseDate: DateTime
  shipmentMethod: MarkingCodeShipmentMethod
  runningNumber: number
}

export class MarkingCodeError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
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

export async function nextDailyMarkingCodeNumber(
  purchaseDate: DateTime,
  trx: TransactionClientContract
) {
  const date = purchaseDate.toISODate()
  if (!date) {
    throw new MarkingCodeError('Tanggal pembelian tidak valid', 422)
  }

  const result = await trx.rawQuery(
    `
      INSERT INTO marking_code_daily_counters (
        purchase_date, last_number, created_at, updated_at
      ) VALUES (?, 1, NOW(), NOW())
      ON CONFLICT (purchase_date)
      DO UPDATE SET
        last_number = marking_code_daily_counters.last_number + 1,
        updated_at = NOW()
      RETURNING last_number
    `,
    [date]
  )

  return Number(result.rows[0].last_number)
}

export default class MarkingCodeService {
  static async create(actor: User, input: CreateMarkingCodeInput) {
    return db.transaction(async (trx) => {
      const foundDetails = await PurchaseDetail.query({ client: trx })
        .whereIn('id', input.purchaseDetailIds)
        .preload('supplier')

      if (foundDetails.length !== input.purchaseDetailIds.length) {
        throw new MarkingCodeError('Beberapa detail pembelian tidak ditemukan')
      }
      if (new Set(input.purchaseDetailIds).size !== input.purchaseDetailIds.length) {
        throw new MarkingCodeError('Detail pembelian tidak boleh duplikat')
      }

      const detailsById = new Map(foundDetails.map((detail) => [detail.id, detail]))
      const details = input.purchaseDetailIds.map((id) => detailsById.get(id)!)

      const supplierIds = new Set(details.map((detail) => detail.supplierId))
      if (supplierIds.size !== 1 || !details[0].supplierId) {
        throw new MarkingCodeError(
          'Marking code hanya bisa dibuat dari detail pembelian dengan supplier yang sama'
        )
      }

      const supplierPurchaseIds = new Set(details.map((detail) => detail.supplierPurchaseId))
      if (supplierPurchaseIds.size !== 1 || !details[0].supplierPurchaseId) {
        throw new MarkingCodeError(
          'Marking code hanya bisa dibuat dari satu pembelian toko yang sama'
        )
      }

      const supplierPurchase = await SupplierPurchase.query({ client: trx })
        .where('id', details[0].supplierPurchaseId!)
        .preload('batch')
        .first()

      if (!supplierPurchase) {
        throw new MarkingCodeError('Pembelian tidak ditemukan', 404)
      }
      if (supplierPurchase.status !== SupplierPurchaseStatus.finalized) {
        throw new MarkingCodeError('Pembelian supplier belum difinalisasi')
      }
      if (supplierPurchase.supplierId !== details[0].supplierId) {
        throw new MarkingCodeError('Supplier detail pembelian tidak sesuai dengan pembelian toko')
      }

      const purchaseIds = new Set(details.map((detail) => detail.purchaseId))
      if (purchaseIds.size !== 1 || !details[0].purchaseId) {
        throw new MarkingCodeError('Detail pembelian harus berada pada satu purchase yang sama')
      }
      const purchaseId = details[0].purchaseId!
      if (supplierPurchase.purchaseBatchId && supplierPurchase.purchaseBatchId !== purchaseId) {
        throw new MarkingCodeError('Batch pembelian tidak sesuai dengan detail pembelian')
      }

      const batch = await PurchaseBatch.query({ client: trx }).where('id', purchaseId).first()
      if (!batch) {
        throw new MarkingCodeError('Batch pembelian tidak ditemukan', 404)
      }
      const purchaseBatch = sanitizePurchaseBatch(batch.batchNumber)
      if (!purchaseBatch) {
        throw new MarkingCodeError('Nomor batch pembelian tidak valid')
      }

      const purchaseDate = markingCodePurchaseDate(supplierPurchase.createdAt)
      const runningNumber = await nextDailyMarkingCodeNumber(purchaseDate, trx)
      const codeParts = {
        cityCode: input.cityCode,
        purchaseBatch,
        prefix: 'LUMINA',
        purchaseDate: purchaseDate.toFormat('ddLLyyyy'),
        shipmentMethod: input.shipmentMethod,
        runningNumber,
      }
      const code = formatMarkingCode({
        cityCode: input.cityCode,
        purchaseBatch,
        purchaseDate,
        shipmentMethod: input.shipmentMethod,
        runningNumber,
      })
      const totalCbm = details.reduce((total, detail) => total + Number(detail.totalCbm ?? 0), 0)

      const markingCode = new MarkingCode()
      markingCode.useTransaction(trx)
      markingCode.merge({
        code,
        purchaseId,
        supplierId: details[0].supplierId,
        cityCode: input.cityCode,
        purchaseBatch,
        purchaseDate,
        prefix: 'LUMINA',
        segment1: input.cityCode,
        segment2: purchaseBatch,
        segment3: purchaseDate.toFormat('ddLLyyyy'),
        segment4: null,
        shipmentMethod: input.shipmentMethod,
        supplierCode: '-',
        runningNumber,
        totalCbm: totalCbm.toFixed(6),
        cartonQty:
          input.cartonQty ?? details.reduce((total, detail) => total + Number(detail.qty ?? 0), 0),
        codeParts,
        downloadCount: 0,
        createdBy: actor.id,
      })
      await markingCode.save()

      for (const [index, detail] of details.entries()) {
        const markingCodeDetail = new MarkingCodeDetail()
        markingCodeDetail.useTransaction(trx)
        markingCodeDetail.merge({
          markingCodeId: markingCode.id,
          purchaseDetailId: detail.id,
          lineNo: index + 1,
          qty: Number(detail.qty),
          totalCbm: Number(detail.totalCbm ?? 0).toFixed(6),
          productId: detail.productId,
          supplierId: detail.supplierId,
        })
        await markingCodeDetail.save()
      }

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'marking_code.created',
          resourceType: 'marking_code',
          resourceId: markingCode.id,
          newValues: {
            code: markingCode.code,
            purchaseId: markingCode.purchaseId,
            supplierId: markingCode.supplierId,
            purchaseDetailIds: input.purchaseDetailIds,
          },
        },
        trx
      )

      await markingCode.load('supplier')
      await markingCode.load('details', (query) =>
        query.preload('product').orderBy('lineNo', 'asc')
      )

      return markingCode
    })
  }

  static async loadForDownload(id: string) {
    const markingCode = await MarkingCode.query()
      .where('id', id)
      .preload('supplier')
      .preload('details', (details) => {
        details.orderBy('lineNo', 'asc').preload('purchaseDetail', (purchaseDetail) => {
          purchaseDetail.preload('purchase').preload('product', (product) => {
            product.preload('unit')
          })
        })
      })
      .first()

    if (!markingCode) {
      throw new MarkingCodeError('Marking code tidak ditemukan', 404)
    }

    return markingCode
  }

  static async markDownloaded(id: string) {
    await db
      .from('marking_codes')
      .where('id', id)
      .update({
        download_count: db.raw('COALESCE(download_count, 0) + 1'),
        last_downloaded_at: db.raw('NOW()'),
        updated_at: db.raw('NOW()'),
      })
  }

  static async destroy(actor: User, id: string) {
    return db.transaction(async (trx) => {
      const markingCode = await MarkingCode.query({ client: trx })
        .where('id', id)
        .forUpdate()
        .first()

      if (!markingCode) {
        throw new MarkingCodeError('Marking code tidak ditemukan', 404)
      }

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'marking_code.deleted',
          resourceType: 'marking_code',
          resourceId: markingCode.id,
          oldValues: {
            code: markingCode.code,
            purchaseId: markingCode.purchaseId,
            supplierId: markingCode.supplierId,
          },
        },
        trx
      )

      await markingCode.delete()
    })
  }
}
