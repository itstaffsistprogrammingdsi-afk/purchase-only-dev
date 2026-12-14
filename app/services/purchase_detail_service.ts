import db from '@adonisjs/lucid/services/db'
import Purchase from '#models/purchase'
import PurchaseBatch from '#models/purchase_batch'
import PurchaseDetail from '#models/purchase_detail'
import MarkingCode from '#models/marking_code'
import SupplierPurchase from '#models/supplier_purchase'
import PurchaseAuditEvent from '#models/purchase_audit_event'
import WarehouseReadRepository from '#services/warehouse_read_repository'
import { derivePurchaseStatus } from '#services/purchase_status_service'

export class PurchaseDetailError extends Error {
  constructor(
    message: string,
    public status: number = 404
  ) {
    super(message)
  }
}

function numberValue(value: string | number | null | undefined) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

export default class PurchaseDetailService {
  static async detail(purchaseId: string) {
    const [batch, purchase, details, markingCodes] = await Promise.all([
      PurchaseBatch.find(purchaseId),
      Purchase.find(purchaseId),
      PurchaseDetail.query()
        .where('purchaseId', purchaseId)
        .preload('product')
        .preload('supplier')
        .preload('targetWarehouse')
        .preload('targetDivision')
        .preload('supplierPurchase', (query) => query.preload('supplier'))
        .preload('markingCodeDetails', (query) => query.preload('markingCode'))
        .orderBy('createdAt', 'asc'),
      MarkingCode.query()
        .where('purchaseId', purchaseId)
        .preload('supplier')
        .preload('details', (query) => query.preload('product'))
        .orderBy('createdAt', 'desc'),
    ])

    if (!batch && !purchase) {
      throw new PurchaseDetailError('Purchase tidak ditemukan')
    }

    const detailIds = details.map((detail) => detail.id)
    const [receiptRows, storageRows] = await Promise.all([
      WarehouseReadRepository.receiptSummary(detailIds),
      WarehouseReadRepository.finishedStorageSummary(detailIds),
    ])
    const receiptByDetail = new Map(receiptRows.map((row) => [row.purchase_detail_id, row]))
    const storageByDetail = new Map(storageRows.map((row) => [row.purchase_detail_id, row]))

    const detailRows = details.map((detail) => {
      const receipt = receiptByDetail.get(detail.id)
      const storage = storageByDetail.get(detail.id)
      const ordered = numberValue(detail.qty)
      const received = numberValue(receipt?.received_qty)
      const stored = numberValue(storage?.stored_qty)
      const remaining = Math.max(0, ordered - received)
      const supplierStatus = detail.supplierPurchase?.status ?? 'finalized'
      const hasDestination = Boolean(detail.targetWarehouseId && detail.targetDivisionId)
      const hasCode = detail.markingCodeDetails.length > 0

      return {
        id: detail.id,
        product: detail.product
          ? { id: detail.product.id, code: detail.product.code, name: detail.product.name }
          : null,
        supplier: detail.supplier ? { id: detail.supplier.id, name: detail.supplier.name } : null,
        supplierPurchase: detail.supplierPurchase
          ? {
              id: detail.supplierPurchase.id,
              internalNumber: detail.supplierPurchase.internalNumber,
              status: detail.supplierPurchase.status,
              currency: detail.supplierPurchase.currency,
            }
          : null,
        targetWarehouse: detail.targetWarehouse
          ? { id: detail.targetWarehouse.id, name: detail.targetWarehouse.name }
          : null,
        targetDivision: detail.targetDivision
          ? { id: detail.targetDivision.id, name: detail.targetDivision.name }
          : null,
        orderedQty: ordered,
        receivedQty: received,
        remainingQty: remaining,
        storedQty: stored,
        receivedPercent: ordered > 0 ? Math.min(100, (received / ordered) * 100) : 0,
        storedPercent: received > 0 ? Math.min(100, (stored / received) * 100) : 0,
        hasDestination,
        hasCode,
        status: derivePurchaseStatus({
          supplierPurchaseStatus: supplierStatus,
          orderedQty: ordered,
          receivedQty: received,
          storedQty: stored,
          hasDestination,
          hasCode,
        }),
        markingCodes: detail.markingCodeDetails
          .map((row) => row.markingCode?.code)
          .filter((code): code is string => Boolean(code)),
      }
    })

    const supplierPurchaseIds = [
      ...new Set(details.map((detail) => detail.supplierPurchaseId).filter(Boolean)),
    ] as string[]

    const supplierPurchases =
      supplierPurchaseIds.length > 0
        ? await SupplierPurchase.query()
            .whereIn('id', supplierPurchaseIds)
            .preload('supplier')
            .orderBy('createdAt', 'desc')
        : []

    const auditResourceIds = [
      purchaseId,
      ...detailIds,
      ...supplierPurchaseIds,
      ...markingCodes.map((markingCode) => markingCode.id),
    ]
    const auditEvents = await PurchaseAuditEvent.query()
      .whereIn('resourceId', auditResourceIds)
      .preload('actor')
      .orderBy('createdAt', 'desc')
      .limit(200)

    const fieldPhotos =
      detailIds.length > 0
        ? await db
            .from('purchasing_capture_items as i')
            .join('purchasing_capture_photos as p', 'p.item_id', 'i.id')
            .whereIn('i.purchase_detail_id', detailIds)
            .select(
              'i.purchase_detail_id',
              'i.id as capture_item_id',
              'p.id as photo_id',
              'p.side',
              'p.updated_at'
            )
            .orderBy('p.side', 'asc')
        : []

    const orderedQty = detailRows.reduce((total, row) => total + row.orderedQty, 0)
    const receivedQty = detailRows.reduce((total, row) => total + row.receivedQty, 0)
    const remainingQty = detailRows.reduce((total, row) => total + row.remainingQty, 0)
    const storedQty = detailRows.reduce((total, row) => total + row.storedQty, 0)

    return {
      purchase: {
        id: purchaseId,
        batchNumber: batch?.batchNumber ?? purchase?.batchNumber ?? purchase?.purchaseNumber,
        purchaseNumber: purchase?.purchaseNumber ?? null,
        purchaseType: batch?.purchaseType ?? purchase?.purchaseType ?? 'local',
        country: batch?.country ?? purchase?.country ?? null,
        countries:
          batch?.countries ??
          (batch?.country ? [batch.country] : purchase?.country ? [purchase.country] : []),
        departureDate: batch?.departureDate ?? null,
        exchangeRate: batch?.exchangeRate ?? purchase?.exchangeRate ?? null,
        targetCbm: batch?.targetCbm ?? purchase?.targetCbm ?? '0',
        grandTotalCbm: batch?.grandTotalCbm ?? purchase?.grandTotalCbm ?? '0',
        createdAt: batch?.createdAt ?? purchase?.createdAt ?? null,
      },
      monitoring: {
        orderedQty,
        receivedQty,
        remainingQty,
        storedQty,
        receivedPercent: orderedQty > 0 ? Math.min(100, (receivedQty / orderedQty) * 100) : 0,
        storedPercent: receivedQty > 0 ? Math.min(100, (storedQty / receivedQty) * 100) : 0,
        detailsTotal: detailRows.length,
        receivedDetails: detailRows.filter((row) => row.receivedQty > 0).length,
        fullyStoredDetails: detailRows.filter(
          (row) => row.receivedQty > 0 && row.storedQty >= row.receivedQty
        ).length,
        pendingDetails: detailRows.filter((row) => row.remainingQty > 0).length,
      },
      details: detailRows,
      fieldPhotos: fieldPhotos.map((photo) => ({
        purchaseDetailId: photo.purchase_detail_id,
        captureItemId: photo.capture_item_id,
        photoId: photo.photo_id,
        side: photo.side,
      })),
      supplierPurchases,
      markingCodes,
      auditEvents,
    }
  }
}
