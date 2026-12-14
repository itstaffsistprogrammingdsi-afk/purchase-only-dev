import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseMasterDataRequest from '#models/purchase_master_data_request'
import PurchaseAuditService from '#services/purchase_audit_service'
import { MasterDataRequestStatus, MasterDataRequestType, UserRole } from '#types/enums'
import type User from '#models/user'

export class MasterDataRequestError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type CreateMasterDataRequestInput = {
  requestType: MasterDataRequestType
  payload: Record<string, unknown>
  notes?: string
}

export type CreateProductFromRequestInput = {
  code: string
  name?: string
  categoryId: string
  typeId?: string
  unitId?: string
  cbmPerUnit?: number
  lengthCm?: number
  widthCm?: number
  heightCm?: number
  tradeName?: string
  description?: string
  notes?: string
}

export default class MasterDataRequestService {
  static async create(actor: User, input: CreateMasterDataRequestInput) {
    return db.transaction(async (trx) => {
      const request = await PurchaseMasterDataRequest.create(
        {
          requestType: input.requestType,
          requestedBy: actor.id,
          payload: input.payload,
          status: MasterDataRequestStatus.submitted,
          notes: input.notes ?? null,
        },
        { client: trx }
      )

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'master_data_request.submitted',
          resourceType: 'purchase_master_data_request',
          resourceId: request.id,
          newValues: { requestType: input.requestType, status: request.status },
        },
        trx
      )

      return request
    })
  }

  static async approve(actor: User, requestId: string, notes?: string) {
    return db.transaction(async (trx) => {
      const request = await this.lockRequest(requestId, trx)
      this.assertStatus(request, [MasterDataRequestStatus.submitted])

      const previous = request.status
      request.status = MasterDataRequestStatus.approved
      request.reviewedBy = actor.id
      request.reviewedAt = DateTime.now()
      if (notes !== undefined) request.notes = notes
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'master_data_request.approved',
          resourceType: 'purchase_master_data_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: { status: request.status },
        },
        trx
      )

      return request
    })
  }

  static async reject(actor: User, requestId: string, notes: string) {
    return db.transaction(async (trx) => {
      const request = await this.lockRequest(requestId, trx)
      this.assertStatus(request, [MasterDataRequestStatus.submitted])

      const previous = request.status
      request.status = MasterDataRequestStatus.rejected
      request.reviewedBy = actor.id
      request.reviewedAt = DateTime.now()
      request.notes = notes
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'master_data_request.rejected',
          resourceType: 'purchase_master_data_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: { status: request.status, notes },
        },
        trx
      )

      return request
    })
  }

  static async fulfill(actor: User, requestId: string, resolvedMasterId: string, notes?: string) {
    return db.transaction(async (trx) => {
      const request = await this.lockRequest(requestId, trx)
      this.assertStatus(request, [
        MasterDataRequestStatus.submitted,
        MasterDataRequestStatus.approved,
      ])

      await this.assertMasterExists(request.requestType, resolvedMasterId, trx)

      const previous = request.status
      request.status = MasterDataRequestStatus.fulfilled
      request.resolvedMasterId = resolvedMasterId
      request.reviewedBy = actor.id
      request.reviewedAt = DateTime.now()
      if (notes !== undefined) request.notes = notes
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'master_data_request.fulfilled',
          resourceType: 'purchase_master_data_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: { status: request.status, resolvedMasterId },
        },
        trx
      )

      return request
    })
  }

  /**
   * Creates a product master directly from a field-capture request and marks
   * the request fulfilled. The caller resumes any capture finalizations that
   * were waiting for this request.
   */
  static async createProductFromRequest(
    actor: User,
    requestId: string,
    input: CreateProductFromRequestInput
  ) {
    return db.transaction(async (trx) => {
      const request = await this.lockRequest(requestId, trx)
      if (request.requestType !== MasterDataRequestType.product) {
        throw new MasterDataRequestError('Pengajuan ini bukan pengajuan produk.')
      }
      this.assertStatus(request, [
        MasterDataRequestStatus.submitted,
        MasterDataRequestStatus.approved,
      ])

      const code = input.code.trim()
      if (!code) throw new MasterDataRequestError('Kode produk wajib diisi.')

      const duplicate = await trx
        .from('products')
        .whereRaw('lower(code) = ?', [code.toLowerCase()])
        .first()
      if (duplicate) {
        throw new MasterDataRequestError(`Kode produk "${code}" sudah dipakai.`, 409)
      }

      const category = await trx.from('product_categories').where('id', input.categoryId).first()
      if (!category) throw new MasterDataRequestError('Kategori produk tidak ditemukan.')
      if (!category.code) {
        throw new MasterDataRequestError('Kategori produk harus memiliki kode.')
      }

      if (input.typeId) {
        const type = await trx.from('product_types').where('id', input.typeId).first()
        if (!type) throw new MasterDataRequestError('Tipe produk tidak ditemukan.')
      }
      if (input.unitId) {
        const unit = await trx.from('product_units').where('id', input.unitId).first()
        if (!unit) throw new MasterDataRequestError('Satuan produk tidak ditemukan.')
      }

      const payload = request.payload ?? {}
      const name = input.name?.trim() || String(payload.name ?? '').trim()
      if (!name) throw new MasterDataRequestError('Nama produk wajib diisi.')

      const lengthCm = input.lengthCm ?? numberFromPayload(payload.lengthMm, 10)
      const widthCm = input.widthCm ?? numberFromPayload(payload.widthMm, 10)
      const heightCm = input.heightCm ?? numberFromPayload(payload.heightMm, 10)
      const computedCbm = (lengthCm * widthCm * heightCm) / 1_000_000
      const cbmPerUnit = input.cbmPerUnit ?? (computedCbm > 0 ? computedCbm : 0)
      const productId = crypto.randomUUID()

      const [product] = await trx
        .table('products')
        .insert({
          id: productId,
          name,
          code,
          trade_name: input.tradeName ?? payload.tradeName ?? null,
          description: input.description ?? payload.description ?? null,
          category_id: category.id,
          type_id: input.typeId ?? null,
          unit_id: input.unitId ?? null,
          length_cm: lengthCm,
          width_cm: widthCm,
          height_cm: heightCm,
          cbm_per_unit: cbmPerUnit,
          created_at: new Date(),
          updated_at: new Date(),
        })
        .returning('*')

      const previous = request.status
      request.status = MasterDataRequestStatus.fulfilled
      request.resolvedMasterId = productId
      request.reviewedBy = actor.id
      request.reviewedAt = DateTime.now()
      if (input.notes !== undefined) request.notes = input.notes
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'master_data_request.product_created',
          resourceType: 'purchase_master_data_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: {
            status: request.status,
            resolvedMasterId: productId,
            productCode: code,
          },
        },
        trx
      )

      return { request, product }
    })
  }

  /**
   * Branch staff only see their own requests; every other permitted role sees
   * the full queue.
   */
  static list(actor: User) {
    const query = PurchaseMasterDataRequest.query()
      .preload('requester')
      .orderBy('createdAt', 'desc')

    if (actor.role === UserRole.branch_warehouse_staff) {
      query.where('requestedBy', actor.id)
    }

    return query
  }

  private static async lockRequest(requestId: string, trx: QueryClientContract) {
    const request = await PurchaseMasterDataRequest.query({ client: trx })
      .where('id', requestId)
      .forUpdate()
      .first()

    if (!request) throw new MasterDataRequestError('Master data request not found', 404)
    return request
  }

  private static assertStatus(
    request: PurchaseMasterDataRequest,
    allowed: MasterDataRequestStatus[]
  ) {
    if (!allowed.includes(request.status)) {
      throw new MasterDataRequestError(
        `Master data request is ${request.status} and cannot be changed`,
        409
      )
    }
  }

  /**
   * `resolved_master_id` is a plain UUID column, so the service must prove the
   * row exists in the table matching the request type before accepting it.
   */
  private static async assertMasterExists(
    requestType: MasterDataRequestType,
    resolvedMasterId: string,
    trx: QueryClientContract
  ) {
    const table = requestType === MasterDataRequestType.product ? 'products' : 'suppliers'
    const row = await trx.from(table).where('id', resolvedMasterId).first()

    if (!row) {
      throw new MasterDataRequestError(`Resolved ${requestType} master id does not exist`, 422)
    }
  }
}

function numberFromPayload(value: unknown, divisor: number) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed / divisor : 0
}
