import db from '@adonisjs/lucid/services/db'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import PurchaseRequest from '#models/purchase_request'
import PurchaseRequestItem from '#models/purchase_request_item'
import PurchaseAuditService from '#services/purchase_audit_service'
import { PurchaseRequestStatus, UserRole } from '#types/enums'
import type User from '#models/user'

export class PurchaseRequestError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export type PurchaseRequestInput = {
  requesterWarehouseId: string
  sourceWarehouseId: string
  requesterDivisionId: string
  notes?: string
  items: { productId: string; variantId?: string; requestedQty: number; notes?: string }[]
}

export type PurchaseRequestApprovalInput = {
  items?: { id: string; approvedQty: number }[]
}

export default class PurchaseRequestService {
  static generateRequestNumber(now = new Date()) {
    const date = now.toISOString().slice(0, 10).replaceAll('-', '')
    const random = crypto.randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()
    return `PR/${date}/${random}`
  }

  static async create(actor: User, input: PurchaseRequestInput) {
    return db.transaction(async (trx) => {
      const request = await PurchaseRequest.create(
        {
          requestNumber: this.generateRequestNumber(),
          requesterWarehouseId: input.requesterWarehouseId,
          sourceWarehouseId: input.sourceWarehouseId,
          requesterDivisionId: input.requesterDivisionId,
          status: PurchaseRequestStatus.draft,
          requestedBy: actor.id,
          requestedAt: DateTime.now(),
          notes: input.notes ?? null,
        },
        { client: trx }
      )

      await this.replaceItems(request.id, input.items, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_request.created',
          resourceType: 'purchase_request',
          resourceId: request.id,
          newValues: { status: request.status, items: input.items.length },
        },
        trx
      )

      return request
    })
  }

  static async update(actor: User, requestId: string, input: PurchaseRequestInput) {
    return db.transaction(async (trx) => {
      const request = await this.lock(requestId, trx)
      if (request.status !== PurchaseRequestStatus.draft) {
        throw new PurchaseRequestError('Only draft requests can be edited', 409)
      }

      request.requesterWarehouseId = input.requesterWarehouseId
      request.sourceWarehouseId = input.sourceWarehouseId
      request.requesterDivisionId = input.requesterDivisionId
      if (input.notes !== undefined) request.notes = input.notes
      await request.save()

      await PurchaseRequestItem.query({ client: trx })
        .where('purchaseRequestId', request.id)
        .delete()
      await this.replaceItems(request.id, input.items, trx)

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_request.updated',
          resourceType: 'purchase_request',
          resourceId: request.id,
          newValues: { items: input.items.length },
        },
        trx
      )

      return request
    })
  }

  static async submit(actor: User, requestId: string) {
    return this.transition(actor, requestId, {
      from: [PurchaseRequestStatus.draft],
      to: PurchaseRequestStatus.submitted,
      action: 'purchase_request.submitted',
    })
  }

  static async approve(actor: User, requestId: string, input: PurchaseRequestApprovalInput = {}) {
    return db.transaction(async (trx) => {
      const request = await this.lock(requestId, trx)
      if (request.status !== PurchaseRequestStatus.submitted) {
        throw new PurchaseRequestError('Only submitted requests can be approved', 409)
      }

      const items = await PurchaseRequestItem.query({ client: trx }).where(
        'purchaseRequestId',
        request.id
      )
      if (items.length === 0) {
        throw new PurchaseRequestError('Request has no items', 422)
      }

      const submittedQty = new Map(
        input.items?.map((item) => [item.id, Number(item.approvedQty)]) ?? []
      )

      if (input.items) {
        if (submittedQty.size !== items.length) {
          throw new PurchaseRequestError('Semua item request harus disertakan saat approve', 422)
        }

        for (const item of items) {
          if (!submittedQty.has(item.id)) {
            throw new PurchaseRequestError('Item request tidak lengkap saat approve', 422)
          }
        }
      }

      const approvals = items.map((item) => {
        const requestedQty = Number(item.requestedQty)
        const approvedQty = input.items ? (submittedQty.get(item.id) as number) : requestedQty

        if (!Number.isFinite(approvedQty) || approvedQty < 0) {
          throw new PurchaseRequestError('Qty disetujui tidak valid', 422)
        }
        if (approvedQty > requestedQty) {
          throw new PurchaseRequestError(
            `Qty disetujui untuk produk ${item.productId} melebihi qty diminta`,
            422
          )
        }

        return {
          item,
          requestedQty,
          approvedQty: Math.round(approvedQty * 10000) / 10000,
        }
      })

      if (approvals.every((approval) => approval.approvedQty === 0)) {
        throw new PurchaseRequestError(
          'Minimal satu item harus disetujui lebih dari 0; gunakan Tolak jika tidak ada yang disetujui',
          422
        )
      }

      const previous = request.status
      const previousItems = approvals.map(({ item, requestedQty }) => ({
        id: item.id,
        requestedQty,
        approvedQty: Number(item.approvedQty),
      }))

      for (const approval of approvals) {
        approval.item.approvedQty = String(approval.approvedQty)
        await approval.item.save()
      }

      request.status = PurchaseRequestStatus.approved
      request.approvedBy = actor.id
      request.approvedAt = DateTime.now()
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_request.approved',
          resourceType: 'purchase_request',
          resourceId: request.id,
          oldValues: { status: previous, items: previousItems },
          newValues: {
            status: request.status,
            items: approvals.map(({ item, requestedQty, approvedQty }) => ({
              id: item.id,
              productId: item.productId,
              requestedQty,
              approvedQty,
            })),
          },
        },
        trx
      )

      return request
    })
  }

  static async reject(actor: User, requestId: string, notes: string) {
    return db.transaction(async (trx) => {
      const request = await this.lock(requestId, trx)
      if (request.status !== PurchaseRequestStatus.submitted) {
        throw new PurchaseRequestError('Only submitted requests can be rejected', 409)
      }

      const previous = request.status
      request.status = PurchaseRequestStatus.rejected
      request.notes = notes
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_request.rejected',
          resourceType: 'purchase_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: { status: request.status, notes },
        },
        trx
      )

      return request
    })
  }

  static async cancel(actor: User, requestId: string) {
    return this.transition(actor, requestId, {
      from: [
        PurchaseRequestStatus.draft,
        PurchaseRequestStatus.submitted,
        PurchaseRequestStatus.approved,
      ],
      to: PurchaseRequestStatus.cancelled,
      action: 'purchase_request.cancelled',
    })
  }

  /**
   * Only requests that were never approved can be removed. Anything already
   * approved keeps its history and must be cancelled instead.
   */
  static async delete(actor: User, requestId: string) {
    return db.transaction(async (trx) => {
      const request = await this.lock(requestId, trx)
      const deletable: PurchaseRequestStatus[] = [
        PurchaseRequestStatus.draft,
        PurchaseRequestStatus.rejected,
        PurchaseRequestStatus.cancelled,
      ]

      if (!deletable.includes(request.status)) {
        throw new PurchaseRequestError(
          'Only draft, rejected, or cancelled requests can be deleted',
          409
        )
      }

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_request.deleted',
          resourceType: 'purchase_request',
          resourceId: request.id,
          oldValues: { status: request.status, requestNumber: request.requestNumber },
        },
        trx
      )

      await PurchaseRequestItem.query({ client: trx })
        .where('purchaseRequestId', request.id)
        .delete()
      await request.delete()
    })
  }

  /**
   * Branch staff see their own requests only; the other permitted roles see
   * the full queue.
   */
  static list(actor: User) {
    const query = PurchaseRequest.query()
      .preload('items', (itemsQuery) => itemsQuery.preload('product').preload('variant'))
      .preload('requester')
      .preload('approver')
      .orderBy('createdAt', 'desc')

    if (actor.role === UserRole.branch_warehouse_staff) {
      query.where('requestedBy', actor.id)
    }

    return query
  }

  static async findScoped(actor: User, requestId: string) {
    const request = await PurchaseRequest.query()
      .where('id', requestId)
      .preload('items', (itemsQuery) => itemsQuery.preload('product').preload('variant'))
      .preload('requester')
      .preload('approver')
      .firstOrFail()

    if (actor.role === UserRole.branch_warehouse_staff && request.requestedBy !== actor.id) {
      throw new PurchaseRequestError('Request not found', 404)
    }

    return request
  }

  static fulfillableItems() {
    return PurchaseRequestItem.query()
      .whereHas('purchaseRequest', (query) => {
        query.where('status', PurchaseRequestStatus.approved)
      })
      .whereNull('fullfilledByPurchaseDetailId')
      .preload('product')
      .preload('variant')
      .preload('purchaseRequest')
      .orderBy('createdAt', 'asc')
  }

  private static async replaceItems(
    requestId: string,
    items: PurchaseRequestInput['items'],
    trx: QueryClientContract
  ) {
    for (const item of items) {
      await PurchaseRequestItem.create(
        {
          purchaseRequestId: requestId,
          productId: item.productId,
          variantId: item.variantId ?? null,
          requestedQty: String(item.requestedQty),
          approvedQty: '0',
          fulfilledQty: '0',
          notes: item.notes ?? null,
        },
        { client: trx }
      )
    }
  }

  private static async transition(
    actor: User,
    requestId: string,
    options: {
      from: PurchaseRequestStatus[]
      to: PurchaseRequestStatus
      action: string
    }
  ) {
    return db.transaction(async (trx) => {
      const request = await this.lock(requestId, trx)
      if (!options.from.includes(request.status)) {
        throw new PurchaseRequestError(
          `Request is ${request.status} and cannot move to ${options.to}`,
          409
        )
      }

      const previous = request.status
      request.status = options.to
      await request.save()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: options.action,
          resourceType: 'purchase_request',
          resourceId: request.id,
          oldValues: { status: previous },
          newValues: { status: request.status },
        },
        trx
      )

      return request
    })
  }

  private static async lock(requestId: string, trx: QueryClientContract) {
    const request = await PurchaseRequest.query({ client: trx })
      .where('id', requestId)
      .forUpdate()
      .first()

    if (!request) throw new PurchaseRequestError('Purchase request not found', 404)
    return request
  }
}
