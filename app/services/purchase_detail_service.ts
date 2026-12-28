import db from '@adonisjs/lucid/services/db'
import Purchase from '#models/purchase'
import PurchaseBatch from '#models/purchase_batch'
import PurchaseDetail from '#models/purchase_detail'
import MarkingCode from '#models/marking_code'
import SupplierPurchase from '#models/supplier_purchase'
import PurchaseAuditEvent from '#models/purchase_audit_event'
import WarehouseReadRepository from '#services/warehouse_read_repository'
import { derivePurchaseStatus } from '#services/purchase_status_service'
import PurchaseAuditService from '#services/purchase_audit_service'
import MasterDataRequestService, {
  type MeasurementShape,
} from '#services/master_data_request_service'
import type User from '#models/user'

const MEASUREMENT_SHAPES = new Set<MeasurementShape>(['box', 'cylinder', 'sphere', 'irregular'])
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
        .preload('variant')
        .preload('measurements')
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
    const [receiptRows, storageRows, measurementRequestRows] = await Promise.all([
      WarehouseReadRepository.receiptSummary(detailIds),
      WarehouseReadRepository.finishedStorageSummary(detailIds),
      detailIds.length > 0
        ? db
            .from('purchase_master_data_requests')
            .where('source', 'warehouse_measurement')
            .whereIn('source_entity_id', detailIds)
            .orderBy('updated_at', 'desc')
            .select('id', 'status', 'source_entity_id', 'updated_at')
        : Promise.resolve([] as Record<string, unknown>[]),
    ])
    const receiptByDetail = new Map(receiptRows.map((row) => [row.purchase_detail_id, row]))
    const storageByDetail = new Map(storageRows.map((row) => [row.purchase_detail_id, row]))
    const measurementRequestByDetail = new Map<
      string,
      { id: string; status: string; updatedAt: unknown }
    >()
    for (const row of measurementRequestRows) {
      const detailId = String(row.source_entity_id)
      if (!measurementRequestByDetail.has(detailId)) {
        measurementRequestByDetail.set(detailId, {
          id: String(row.id),
          status: String(row.status),
          updatedAt: row.updated_at ?? null,
        })
      }
    }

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
          ? {
              id: detail.product.id,
              code: detail.product.code,
              name: detail.product.name,
              shape: detail.product.shape ?? null,
            }
          : null,
        supplier: detail.supplier ? { id: detail.supplier.id, name: detail.supplier.name } : null,
        variant: detail.variant
          ? { id: detail.variant.id, name: detail.variant.name, code: detail.variant.code }
          : detail.variantName
            ? { id: null, name: detail.variantName, code: detail.variantCode }
            : null,
        measurementStatus: detail.measurementStatus,
        measurementRequest: measurementRequestByDetail.get(detail.id) ?? null,
        cbmPerUnit: numberValue(detail.cbmPerUnit),
        totalCbm: numberValue(detail.totalCbm),
        measurement: detail.measurements[0]
          ? {
              id: detail.measurements[0].id,
              lengthMm: numberValue(detail.measurements[0].lengthMm),
              widthMm: numberValue(detail.measurements[0].widthMm),
              heightMm: numberValue(detail.measurements[0].heightMm),
              diameterMm: numberValue(detail.measurements[0].diameterMm),
              cbmPerUnit: numberValue(detail.measurements[0].cbmPerUnit),
              method: detail.measurements[0].method,
              source: detail.measurements[0].source,
              measuredAt: detail.measurements[0].measuredAt,
              notes: detail.measurements[0].notes,
            }
          : null,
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
          measurementStatus: detail.measurementStatus,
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

  static async fieldPhotoPath(purchaseId: string, photoId: string) {
    if (!UUID_PATTERN.test(purchaseId) || !UUID_PATTERN.test(photoId)) return null
    const photo = await db
      .from('purchasing_capture_photos as p')
      .join('purchasing_capture_items as i', 'i.id', 'p.item_id')
      .join('purchase_details as d', 'd.id', 'i.purchase_detail_id')
      .where('p.id', photoId)
      .where('d.purchase_id', purchaseId)
      .select('p.path')
      .first()
    return photo ? String(photo.path) : null
  }

  static async recordWarehouseMeasurement(
    actor: User,
    detailId: string,
    input: {
      shape?: 'box' | 'cylinder' | 'sphere' | 'irregular'
      lengthMm?: number
      widthMm?: number
      heightMm?: number
      diameterMm?: number
      cbmPerUnit?: number
      notes?: string
      source?: 'warehouse' | 'web_photo'
    }
  ) {
    return db.transaction(async (trx) => {
      const detail = await PurchaseDetail.query({ client: trx })
        .where('id', detailId)
        .forUpdate()
        .first()
      if (!detail) throw new PurchaseDetailError('Purchase detail tidak ditemukan')

      const product = await trx
        .from('products')
        .where('id', detail.productId)
        .select(
          'id',
          'name',
          'shape',
          'length_cm',
          'width_cm',
          'height_cm',
          'diameter_cm',
          'cbm_per_unit'
        )
        .first()
      const productShape =
        product?.shape && MEASUREMENT_SHAPES.has(product.shape as MeasurementShape)
          ? (product.shape as MeasurementShape)
          : 'box'
      const shape: MeasurementShape = input.shape ?? productShape
      const source = input.source === 'web_photo' ? 'web_photo' : 'warehouse'
      const method = source === 'web_photo' ? 'photo_analysis' : 'warehouse'
      const lengthMm = this.positiveMeasurement(input.lengthMm, 'Panjang')
      const widthMm = this.positiveMeasurement(input.widthMm, 'Lebar')
      const heightMm = this.positiveMeasurement(input.heightMm, 'Tinggi')
      const diameterMm = this.positiveMeasurement(input.diameterMm, 'Diameter')

      if (shape === 'sphere' && !diameterMm) {
        throw new PurchaseDetailError('Diameter wajib diisi untuk barang berbentuk bola', 422)
      }
      if (shape === 'cylinder' && (!diameterMm || !heightMm)) {
        throw new PurchaseDetailError(
          'Diameter dan tinggi wajib diisi untuk barang berbentuk tabung',
          422
        )
      }
      if (shape === 'box' && (!lengthMm || !widthMm || !heightMm)) {
        throw new PurchaseDetailError(
          'Panjang, lebar, dan tinggi wajib diisi untuk barang berbentuk kotak',
          422
        )
      }

      const cbmPerUnit =
        input.cbmPerUnit ??
        (shape === 'sphere'
          ? (Math.PI * diameterMm! ** 3) / 6 / 1_000_000_000
          : shape === 'cylinder'
            ? (Math.PI * diameterMm! ** 2 * heightMm!) / 4 / 1_000_000_000
            : lengthMm && widthMm && heightMm
              ? (lengthMm * widthMm * heightMm) / 1_000_000_000
              : null)

      if (!cbmPerUnit || !Number.isFinite(cbmPerUnit) || cbmPerUnit <= 0) {
        throw new PurchaseDetailError('CBM per unit wajib dapat dihitung', 422)
      }

      const measuredAt = new Date()
      await trx
        .table('purchase_detail_measurements')
        .insert({
          id: crypto.randomUUID(),
          purchase_detail_id: detail.id,
          length_mm: lengthMm,
          width_mm: widthMm,
          height_mm: heightMm,
          diameter_mm: diameterMm,
          cbm_per_unit: cbmPerUnit,
          method,
          source,
          measured_by: actor.id,
          measured_at: measuredAt,
          notes: input.notes ?? null,
          created_at: measuredAt,
          updated_at: measuredAt,
        })
        .onConflict('purchase_detail_id')
        .merge({
          length_mm: lengthMm,
          width_mm: widthMm,
          height_mm: heightMm,
          diameter_mm: diameterMm,
          cbm_per_unit: cbmPerUnit,
          method,
          source,
          measured_by: actor.id,
          measured_at: measuredAt,
          notes: input.notes ?? null,
          updated_at: measuredAt,
        })

      const totalCbm = cbmPerUnit * Number(detail.qty)
      await trx.from('purchase_details').where('id', detail.id).update({
        cbm_per_unit: cbmPerUnit,
        total_cbm: totalCbm,
        measurement_status: 'completed',
        updated_at: measuredAt,
      })

      if (detail.purchaseId) {
        const total = await trx
          .from('purchase_details')
          .where('purchase_id', detail.purchaseId)
          .select(trx.raw('COALESCE(SUM(total_cbm), 0) as total'))
          .first()
        await trx
          .from('purchases')
          .where('id', detail.purchaseId)
          .update({ grand_total_cbm: Number(total?.total ?? 0), updated_at: measuredAt })
        await trx
          .from('purchase_batches')
          .where('id', detail.purchaseId)
          .update({ grand_total_cbm: Number(total?.total ?? 0), updated_at: measuredAt })
      }

      const masterDataRequest = product
        ? await MasterDataRequestService.syncMeasurementRequest(
            {
              actorId: actor.id,
              detail: {
                id: detail.id,
                purchaseId: detail.purchaseId ?? null,
                productId: detail.productId,
                qty: Number(detail.qty),
              },
              product: {
                id: String(product.id),
                name: String(product.name),
                shape: product.shape ? String(product.shape) : null,
                length_cm: product.length_cm,
                width_cm: product.width_cm,
                height_cm: product.height_cm,
                diameter_cm: product.diameter_cm,
                cbm_per_unit: product.cbm_per_unit,
              },
              measurement: {
                shape,
                lengthMm,
                widthMm,
                heightMm,
                diameterMm,
                cbmPerUnit,
              },
              measuredAt,
            },
            trx
          )
        : null

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_detail.warehouse_measured',
          resourceType: 'purchase_detail',
          resourceId: detail.id,
          newValues: {
            shape,
            lengthMm,
            widthMm,
            heightMm,
            diameterMm,
            cbmPerUnit,
            source,
            masterDataRequestId: masterDataRequest?.id ?? null,
          },
        },
        trx
      )

      return {
        detailId: detail.id,
        measurementStatus: 'completed',
        lengthMm,
        widthMm,
        heightMm,
        diameterMm,
        cbmPerUnit,
        totalCbm,
        measuredAt: measuredAt.toISOString(),
        source,
        method,
        masterDataRequest,
      }
    })
  }

  private static positiveMeasurement(value: number | undefined, label: string) {
    if (value === undefined || value === null) return null
    if (!Number.isFinite(value) || value <= 0 || value > 500000) {
      throw new PurchaseDetailError(`${label} tidak valid`, 422)
    }
    return value
  }
}
