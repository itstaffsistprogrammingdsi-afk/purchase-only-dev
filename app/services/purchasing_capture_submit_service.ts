import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import CompatibilityBridgeService from '#services/compatibility_bridge_service'
import { PurchaseType } from '#types/enums'
import SupplierService from '#services/supplier_service'
import SupplierPurchaseService from '#services/supplier_purchase_service'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type RawRow = Record<string, unknown>

export type CaptureSubmitInput = {
  clientMutationId: string
  deviceId?: string | null
  fieldFinalizedAt?: string | null
  version?: number | null
  resume?: boolean
}

export type CaptureBlocker = {
  type: string
  message: string
  itemId?: string
  requestId?: string
  productId?: string
}

export type CaptureSubmitResponse = {
  status: string
  linkId?: string
  supplierPurchaseId?: string | null
  purchaseBatchId?: string | null
  supplierId?: string | null
  details?: { captureItemId: string; purchaseDetailId: string; code: string }[]
  blockers?: CaptureBlocker[]
  fieldFinalizedAt?: string | null
  message?: string
}

export class CaptureSubmitError extends Error {
  constructor(
    message: string,
    public status: number = 422,
    public current?: RawRow,
    public blockers?: CaptureBlocker[]
  ) {
    super(message)
  }
}

function uuid(value: unknown, field: string) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw new CaptureSubmitError(`${field} tidak valid.`)
  }
  return value
}

function optionalUuid(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  return uuid(value, 'ID')
}

function iso(value: unknown) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  return String(value)
}

function fieldDate(value: unknown) {
  if (!value) return null
  const parsed = DateTime.fromISO(String(value))
  if (!parsed.isValid) return null
  const now = DateTime.now()
  if (parsed > now.plus({ hours: 1 }) || parsed < now.minus({ days: 14 })) return null
  return parsed
}

function dateOnly(value: unknown) {
  if (!value) return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function number(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

const CAPTURE_SHAPES = new Set(['box', 'cylinder', 'sphere', 'irregular'])

function captureItemShape(item: RawRow): string {
  if (typeof item.shape === 'string' && CAPTURE_SHAPES.has(item.shape)) return item.shape
  const diameter =
    item.diameter_mm === null || item.diameter_mm === undefined ? 0 : Number(item.diameter_mm)
  const height =
    item.height_mm === null || item.height_mm === undefined ? 0 : Number(item.height_mm)
  const length =
    item.length_mm === null || item.length_mm === undefined ? 0 : Number(item.length_mm)
  const width = item.width_mm === null || item.width_mm === undefined ? 0 : Number(item.width_mm)
  if (diameter > 0 && !(length > 0) && !(width > 0)) {
    return height > 0 ? 'cylinder' : 'sphere'
  }
  return 'box'
}

function responseFromLink(link: RawRow): CaptureSubmitResponse {
  let stored: Record<string, unknown> = {}
  if (link.response) {
    stored =
      typeof link.response === 'string'
        ? (JSON.parse(link.response) as Record<string, unknown>)
        : (link.response as Record<string, unknown>)
  }

  return {
    ...(stored as unknown as CaptureSubmitResponse),
    status: String(link.status),
    linkId: String(link.id),
    supplierPurchaseId: link.supplier_purchase_id ? String(link.supplier_purchase_id) : null,
    purchaseBatchId: link.purchase_batch_id ? String(link.purchase_batch_id) : null,
    supplierId: link.supplier_id ? String(link.supplier_id) : null,
    fieldFinalizedAt: iso(link.field_finalized_at),
  }
}

export default class PurchasingCaptureSubmitService {
  static async submitVisit(actor: User, visitIdInput: string, input: CaptureSubmitInput) {
    const visitId = uuid(visitIdInput, 'ID pembelian')
    const clientMutationId = uuid(input.clientMutationId, 'Client mutation')
    const deviceId = optionalUuid(input.deviceId)
    const requestedAt = fieldDate(input.fieldFinalizedAt)

    return db.transaction(async (trx) => {
      await trx
        .table('purchase_capture_links')
        .insert({
          visit_id: visitId,
          client_mutation_id: clientMutationId,
          device_id: deviceId,
          status: 'pending',
          attempts: 0,
        })
        .onConflict('visit_id')
        .ignore()

      const link = await trx
        .from('purchase_capture_links')
        .where('visit_id', visitId)
        .forUpdate()
        .first()

      if (!link)
        throw new CaptureSubmitError('Tautan penyelesaian pembelian tidak dapat dibuat.', 500)

      if (link.status === 'finalized') return responseFromLink(link)
      if (link.status === 'pending_review' && !input.resume) return responseFromLink(link)

      const visit = await trx
        .from('purchasing_capture_visits')
        .where('id', visitId)
        .where('user_id', actor.id)
        .first()
      if (!visit) throw new CaptureSubmitError('Pembelian tidak ditemukan.', 404)

      if (input.version && Number(input.version) !== Number(visit.version)) {
        throw new CaptureSubmitError(
          'Pembelian berubah sebelum diselesaikan. Kirim ulang lalu coba lagi.',
          409,
          visit
        )
      }

      const finalizedAt = requestedAt ?? fieldDate(link.field_finalized_at) ?? DateTime.now()

      await trx
        .from('purchase_capture_links')
        .where('id', link.id)
        .update({
          client_mutation_id: clientMutationId,
          device_id: deviceId,
          status: 'pending',
          attempts: Number(link.attempts) + 1,
          last_error: null,
          field_finalized_at: finalizedAt.toISO(),
          updated_at: new Date(),
        })

      const items = await trx
        .from('purchasing_capture_items')
        .where('visit_id', visitId)
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc')

      const blockers: CaptureBlocker[] = []
      const resolvedProducts = new Map<string, string>()

      if (!visit.name) blockers.push({ type: 'header', message: 'Judul pembelian wajib diisi.' })
      if (!visit.supplier_id && !visit.supplier_name) {
        blockers.push({ type: 'header', message: 'Supplier wajib diisi.' })
      }
      const isImport = String(visit.purchase_type || 'local') === 'import'
      const currency = isImport
        ? String(visit.currency || '')
            .trim()
            .toUpperCase()
        : 'IDR'
      const exchangeRate = isImport ? number(visit.exchange_rate) : 1
      if (isImport && !currency) {
        blockers.push({ type: 'header', message: 'Mata uang wajib diisi untuk pembelian impor.' })
      }
      if (isImport && (!exchangeRate || exchangeRate <= 0)) {
        blockers.push({
          type: 'header',
          message: 'Kurs wajib diisi dan harus lebih dari 0 untuk pembelian impor.',
        })
      }
      if (items.length === 0) {
        blockers.push({ type: 'item', message: 'Minimal satu barang diperlukan.' })
      }

      for (const item of items) {
        const itemId = String(item.id)
        const qty = number(item.qty)
        const price = number(item.price_per_unit)
        if (!item.name) {
          blockers.push({ type: 'item', itemId, message: 'Nama barang wajib diisi.' })
        }
        if (!Number.isInteger(qty) || qty < 1) {
          blockers.push({
            type: 'item',
            itemId,
            message: 'Jumlah barang harus bilangan bulat > 0.',
          })
        }
        if (price < 0) {
          blockers.push({ type: 'item', itemId, message: 'Harga barang tidak valid.' })
        }

        const targetWarehouse = item.target_warehouse_id || visit.warehouse_id
        const targetDivision = item.target_division_id || visit.division_id
        if (!targetWarehouse || !targetDivision) {
          blockers.push({
            type: 'destination',
            itemId,
            message: 'Gudang dan divisi tujuan barang wajib diisi.',
          })
        }

        const productId = item.product_id ? String(item.product_id) : null
        if (productId) {
          const product = await this.productForFinalization(trx, productId)
          if (!product) {
            blockers.push({
              type: 'product',
              itemId,
              productId,
              message: 'Produk tidak ditemukan.',
            })
          } else {
            resolvedProducts.set(itemId, productId)
            this.assertProductComplete(product, blockers, itemId, productId)
          }
          continue
        }

        const productRef = item.product_ref ? String(item.product_ref) : null
        if (!productRef) {
          blockers.push({
            type: 'product',
            itemId,
            message: 'Pilih produk terdaftar atau kandidat produk baru.',
          })
          continue
        }

        const request = await this.ensureProductRequest(trx, visit, item)
        if (request.status === 'rejected') {
          blockers.push({
            type: 'product_rejected',
            itemId,
            requestId: String(request.id),
            message: `Produk "${item.name}" ditolak saat persetujuan.`,
          })
          continue
        }

        if (request.status !== 'fulfilled' || !request.resolved_master_id) {
          blockers.push({
            type: 'product_review',
            itemId,
            requestId: String(request.id),
            message: `Produk "${item.name}" menunggu persetujuan data master.`,
          })
          continue
        }

        const product = await this.productForFinalization(trx, String(request.resolved_master_id))
        if (!product) {
          blockers.push({
            type: 'product',
            itemId,
            requestId: String(request.id),
            message: 'Produk hasil persetujuan tidak ditemukan.',
          })
          continue
        }

        resolvedProducts.set(itemId, String(product.id))
        const variantId = await this.ensureVariantSnapshot(trx, String(product.id), item)
        await trx.from('purchasing_capture_items').where('id', itemId).update({
          product_id: product.id,
          variant_id: variantId,
          measurement_status: 'pending',
          updated_at: new Date(),
        })
        this.assertProductComplete(product, blockers, itemId, String(product.id))
      }

      if (blockers.length > 0) {
        const status = blockers.every((blocker) => blocker.type === 'product_review')
          ? 'pending_review'
          : 'conflict'
        const response: CaptureSubmitResponse = {
          status,
          linkId: String(link.id),
          blockers,
          fieldFinalizedAt: finalizedAt.toISO(),
          message:
            status === 'pending_review'
              ? 'Menunggu persetujuan produk sebelum pembelian dapat diselesaikan.'
              : 'Penyelesaian pembelian ditahan karena data belum lengkap.',
        }

        await trx.from('purchase_capture_links').where('id', link.id).update({
          status,
          response,
          last_error: response.message,
          updated_at: new Date(),
        })

        await PurchaseAuditService.record(
          {
            actorUserId: actor.id,
            action:
              status === 'pending_review'
                ? 'field_purchase.pending_review'
                : 'field_purchase.conflict',
            resourceType: 'purchasing_capture_visit',
            resourceId: visitId,
            newValues: { status, blockers: blockers.length },
          },
          trx
        )

        return response
      }

      const batch = await this.resolveBatch(actor, visit, trx)
      const supplier = await this.resolveSupplier(actor, visit, trx)
      const purchase = await this.createPurchase(visit, batch, supplier, trx)
      const details = await this.finalizePurchase(
        actor,
        visit,
        items,
        resolvedProducts,
        purchase.id,
        finalizedAt,
        trx
      )

      await trx
        .from('purchasing_capture_visits')
        .where('id', visitId)
        .update({
          purchase_batch_id: batch?.id ?? null,
          batch_number: batch?.batchNumber ?? null,
          supplier_id: supplier.id,
          supplier_name: supplier.name,
          updated_at: new Date(),
        })

      const response: CaptureSubmitResponse = {
        status: 'finalized',
        linkId: String(link.id),
        supplierPurchaseId: purchase.id,
        purchaseBatchId: batch?.id ?? null,
        supplierId: supplier.id,
        details,
        fieldFinalizedAt: finalizedAt.toISO(),
        message: 'Pembelian offline berhasil diselesaikan.',
      }

      await trx
        .from('purchase_capture_links')
        .where('id', link.id)
        .update({
          status: 'finalized',
          supplier_purchase_id: purchase.id,
          purchase_batch_id: batch?.id ?? null,
          supplier_id: supplier.id,
          finalized_at: new Date(),
          response,
          last_error: null,
          updated_at: new Date(),
        })

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'field_purchase.finalized',
          resourceType: 'purchasing_capture_visit',
          resourceId: visitId,
          newValues: {
            supplierPurchaseId: purchase.id,
            purchaseBatchId: batch?.id ?? null,
            supplierId: supplier.id,
            details: details.length,
            fieldFinalizedAt: finalizedAt.toISO(),
          },
        },
        trx
      )

      return response
    })
  }

  static async resumeByRequest(requestId: string) {
    const items = await db
      .from('purchasing_capture_items')
      .where('master_data_request_id', requestId)
      .select('visit_id')
    const visitIds = [...new Set(items.map((item) => String(item.visit_id)))]

    for (const visitId of visitIds) {
      await this.resumeVisit(visitId)
    }
  }

  static async resumeVisit(visitId: string) {
    const link = await db
      .from('purchase_capture_links')
      .where('visit_id', visitId)
      .where('status', 'pending_review')
      .first()
    if (!link) return null

    const visit = await db.from('purchasing_capture_visits').where('id', visitId).first()
    if (!visit) return null

    const user = await db.from('users').where('id', visit.user_id).first()
    if (!user) return null

    const actor = { id: user.id, role: user.role } as User
    return this.submitVisit(actor, visitId, {
      clientMutationId: String(link.client_mutation_id),
      deviceId: link.device_id ? String(link.device_id) : null,
      fieldFinalizedAt: iso(link.field_finalized_at),
      resume: true,
    })
  }

  private static async ensureProductRequest(trx: QueryClientContract, visit: RawRow, item: RawRow) {
    const productRef = String(item.product_ref)
    let request = await trx
      .from('purchase_master_data_requests')
      .where('source', 'offline_capture')
      .where('source_entity_id', productRef)
      .first()

    if (!request) {
      const payload = {
        productRef,
        name: item.name,
        code: item.code,
        tradeName: item.trade_name,
        description: item.description,
        categoryId: item.category_id,
        typeId: item.type_id,
        typeName: item.type_name,
        unit: item.unit,
        shape: captureItemShape(item),
        measureMethod: item.measure_method ? String(item.measure_method) : 'photo',
        lengthMm: item.length_mm,
        widthMm: item.width_mm,
        heightMm: item.height_mm,
        diameterMm: item.diameter_mm,
        variantName: item.variant_label,
        variantCode: item.variant_code,
        variantGroup: item.variant_group,
        visitId: visit.id,
        captureItemId: item.id,
        supplierName: visit.supplier_name,
        batchNumber: visit.batch_number,
      }

      const [inserted] = await trx
        .table('purchase_master_data_requests')
        .insert({
          request_type: 'product',
          requested_by: visit.user_id,
          payload,
          status: 'submitted',
          source: 'offline_capture',
          source_entity_id: productRef,
          created_at: new Date(),
          updated_at: new Date(),
        })
        .returning('*')
      request = inserted
    }

    await trx
      .from('purchasing_capture_items')
      .where('id', String(item.id))
      .update({ master_data_request_id: request.id, updated_at: new Date() })

    return request
  }

  /**
   * Produk baru yang disetujui mewarisi snapshot varian dari item lapangan
   * agar varian tersebut tersedia sebagai master untuk pembelian berikutnya.
   */
  private static async ensureVariantSnapshot(
    trx: QueryClientContract,
    productId: string,
    item: RawRow
  ) {
    const name = item.variant_label ? String(item.variant_label).trim().slice(0, 120) : ''
    if (!name) return null

    let variant = await trx
      .from('product_variants')
      .where('product_id', productId)
      .where('name', name)
      .first()
    if (!variant) {
      const [inserted] = await trx
        .table('product_variants')
        .insert({
          id: crypto.randomUUID(),
          product_id: productId,
          name,
          code: item.variant_code ? String(item.variant_code).slice(0, 120) : null,
          created_at: new Date(),
          updated_at: new Date(),
        })
        .onConflict(['product_id', 'name'])
        .ignore()
        .returning('*')
      variant =
        inserted ??
        (await trx
          .from('product_variants')
          .where('product_id', productId)
          .where('name', name)
          .first())
    }
    return variant ? String(variant.id) : null
  }

  private static async productForFinalization(trx: QueryClientContract, productId: string) {
    return trx
      .from('products as p')
      .leftJoin('product_categories as c', 'c.id', 'p.category_id')
      .where('p.id', productId)
      .select('p.id', 'p.name', 'p.code', 'p.category_id', 'c.code as category_code')
      .first()
  }

  private static assertProductComplete(
    product: RawRow,
    blockers: CaptureBlocker[],
    itemId: string,
    productId: string
  ) {
    if (!product.code) {
      blockers.push({
        type: 'product_incomplete',
        itemId,
        productId,
        message: `Produk "${product.name}" belum memiliki kode master.`,
      })
    }
    if (!product.category_code) {
      blockers.push({
        type: 'product_incomplete',
        itemId,
        productId,
        message: `Produk "${product.name}" belum memiliki kategori berkode.`,
      })
    }
  }

  private static async resolveBatch(actor: User, visit: RawRow, trx: QueryClientContract) {
    if (visit.purchase_batch_id) {
      const batch = await trx
        .from('purchase_batches')
        .where('id', String(visit.purchase_batch_id))
        .first()
      if (!batch) throw new CaptureSubmitError('Batch tidak ditemukan.', 422)
      return batch
    }

    const batchNumber = String(visit.batch_number || '').trim()
    if (!batchNumber) return null

    const existing = await trx.from('purchase_batches').where('batch_number', batchNumber).first()
    if (existing) return existing

    const isImport = visit.purchase_type === 'import'
    const created = await CompatibilityBridgeService.createBatch(
      actor,
      {
        batchNumber,
        purchaseType: isImport ? PurchaseType.import : PurchaseType.local,
        countries: Array.isArray(visit.countries) ? visit.countries.map(String) : [],
        departureDate: dateOnly(visit.departure_date) ?? undefined,
        exchangeRate: isImport
          ? visit.exchange_rate === null || visit.exchange_rate === undefined
            ? undefined
            : Number(visit.exchange_rate)
          : 1,
        targetCbm:
          visit.target_cbm === null || visit.target_cbm === undefined
            ? undefined
            : Number(visit.target_cbm),
      },
      { id: crypto.randomUUID(), client: trx }
    )

    return trx.from('purchase_batches').where('id', created.id).first()
  }

  private static async resolveSupplier(actor: User, visit: RawRow, trx: QueryClientContract) {
    if (visit.supplier_id) {
      const supplier = await trx.from('suppliers').where('id', String(visit.supplier_id)).first()
      if (!supplier) throw new CaptureSubmitError('Supplier tidak ditemukan.', 422)
      return supplier
    }

    const name = String(visit.supplier_name || '').trim()
    if (!name) throw new CaptureSubmitError('Nama supplier wajib diisi.', 422)

    const existing = await trx
      .from('suppliers')
      .whereRaw('lower(name) = ?', [name.toLowerCase()])
      .first()
    if (existing) return existing

    return SupplierService.create(
      actor,
      {
        name,
        city: visit.supplier_city ? String(visit.supplier_city) : undefined,
        address: visit.supplier_address ? String(visit.supplier_address) : undefined,
        currency:
          visit.purchase_type === 'import'
            ? visit.currency
              ? String(visit.currency)
              : undefined
            : 'IDR',
      },
      trx
    )
  }

  private static async createPurchase(
    visit: RawRow,
    batch: RawRow | null,
    supplier: RawRow,
    trx: QueryClientContract
  ) {
    const purchaseId = crypto.randomUUID()
    const purchaseType =
      (batch?.purchase_type ?? visit.purchase_type) === 'import'
        ? PurchaseType.import
        : PurchaseType.local
    const isImport = purchaseType === PurchaseType.import
    const [purchase] = await trx
      .table('supplier_purchases')
      .insert({
        id: purchaseId,
        internal_number: SupplierPurchaseService.generateInternalNumber(),
        purchase_type: purchaseType,
        purchase_batch_id: batch?.id ?? null,
        supplier_id: supplier.id,
        supplier_invoice_number: visit.supplier_invoice_number || null,
        invoice_date: dateOnly(visit.invoice_date),
        currency: isImport ? String(visit.currency || 'IDR').toUpperCase() : 'IDR',
        exchange_rate: isImport
          ? visit.exchange_rate === null || visit.exchange_rate === undefined
            ? 1
            : Number(visit.exchange_rate)
          : 1,
        due_date: dateOnly(visit.due_date),
        status: 'draft',
        workflow_status: 'draft',
        total_amount: 0,
        total_paid: 0,
        input_method: 'offline_capture',
        additional_note: visit.notes,
        created_at: new Date(),
        updated_at: new Date(),
      })
      .returning('*')
    if (!batch) {
      await trx.table('purchases').insert({
        id: purchaseId,
        purchase_number: `DIRECT/${purchase.internal_number}`,
        purchase_type: purchase.purchase_type,
        country: null,
        batch_number: null,
        exchange_rate: purchase.exchange_rate,
        target_cbm: 0,
        grand_total_cbm: 0,
        created_at: new Date(),
        updated_at: new Date(),
      })
    }
    return purchase
  }

  private static async finalizePurchase(
    actor: User,
    visit: RawRow,
    items: RawRow[],
    resolvedProducts: Map<string, string>,
    purchaseId: string,
    finalizedAt: DateTime,
    trx: QueryClientContract
  ) {
    for (const item of items) {
      const targetWarehouseId = item.target_warehouse_id || visit.warehouse_id
      const targetDivisionId = item.target_division_id || visit.division_id
      const persistedItem = await trx
        .from('purchasing_capture_items')
        .where('id', String(item.id))
        .first()
      await trx.table('supplier_purchase_items').insert({
        id: item.id,
        supplier_purchase_id: purchaseId,
        product_id: resolvedProducts.get(String(item.id)),
        variant_id: persistedItem?.variant_id ?? item.variant_id ?? null,
        variant_name: persistedItem?.variant_label ?? item.variant_label ?? null,
        variant_code: persistedItem?.variant_code ?? item.variant_code ?? null,
        qty: number(item.qty),
        price_per_unit: number(item.price_per_unit),
        target_warehouse_id: targetWarehouseId,
        target_division_id: targetDivisionId,
        notes: item.notes,
        created_at: new Date(),
        updated_at: new Date(),
      })
    }

    await SupplierPurchaseService.finalize(actor, purchaseId, {
      client: trx,
      finalizedAt,
      onDetailCreated: async (supplierItem, detail) => {
        await trx.from('purchasing_capture_items').where('id', supplierItem.id).update({
          purchase_detail_id: detail.id,
          product_id: supplierItem.productId,
          updated_at: new Date(),
        })
      },
    })

    const details = await trx
      .from('purchasing_capture_items as i')
      .join('purchase_details as d', 'd.id', 'i.purchase_detail_id')
      .where('d.supplier_purchase_id', purchaseId)
      .select('i.id as capture_item_id', 'd.id as purchase_detail_id', 'd.code')
      .orderBy('d.purchase_detail_number', 'asc')

    return details.map((row) => ({
      captureItemId: String(row.capture_item_id),
      purchaseDetailId: String(row.purchase_detail_id),
      code: String(row.code),
    }))
  }
}
