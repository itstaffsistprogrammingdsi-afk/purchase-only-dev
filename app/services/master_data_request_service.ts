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
