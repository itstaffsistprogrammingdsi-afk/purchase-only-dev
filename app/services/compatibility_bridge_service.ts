import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseBatch from '#models/purchase_batch'
import Purchase from '#models/purchase'
import PurchaseAuditService from '#services/purchase_audit_service'
import type { PurchaseType } from '#types/enums'
import type User from '#models/user'

export class BatchConflictError extends Error {
  status = 409
}

export type CreateBatchInput = {
  batchNumber?: string
  purchaseType: PurchaseType
  country?: string
  departureDate?: string
  exchangeRate?: number
  targetCbm?: number
}

/**
 * Owns the `purchase_batches.id = purchases.id` invariant. Every write happens
 * in one transaction so a batch can never exist without its compatibility row.
 */
export default class CompatibilityBridgeService {
  static generateBatchNumber(now = new Date()) {
    const date = now.toISOString().slice(0, 10).replaceAll('-', '')
    const random = crypto.randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()
    return `PB/${date}/${random}`
  }

  static async createBatch(actor: User, input: CreateBatchInput) {
    const batchNumber = input.batchNumber?.trim() || this.generateBatchNumber()

    try {
      return await db.transaction(async (trx) => {
        const id = crypto.randomUUID()

        const batch = await PurchaseBatch.create(
          {
            id,
            batchNumber,
            purchaseType: input.purchaseType,
            country: input.country ?? null,
            departureDate: input.departureDate ? DateTime.fromISO(input.departureDate) : null,
            exchangeRate: input.exchangeRate !== undefined ? String(input.exchangeRate) : null,
            targetCbm: String(input.targetCbm ?? 0),
            grandTotalCbm: '0',
          },
          { client: trx }
        )

        await Purchase.create(
          {
            id,
            purchaseNumber: `BATCH/${batchNumber}`,
            purchaseType: input.purchaseType,
            country: input.country ?? null,
            batchNumber,
            exchangeRate: input.exchangeRate !== undefined ? String(input.exchangeRate) : null,
            targetCbm: String(input.targetCbm ?? 0),
            grandTotalCbm: '0',
          },
          { client: trx }
        )

        await PurchaseAuditService.record(
          {
            actorUserId: actor.id,
            action: 'purchase_batch.created',
            resourceType: 'purchase_batch',
            resourceId: id,
            newValues: {
              batchNumber,
              purchaseType: input.purchaseType,
              compatibilityPurchaseId: id,
            },
          },
          trx
        )

        return batch
      })
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new BatchConflictError(`Batch number "${batchNumber}" already exists`)
      }
      throw error
    }
  }

  /**
   * Repair helper for the cutover checks: returns the compatibility row and
   * creates it only when it is missing. Never creates a second row for an id.
   */
  static async ensureCompatibilityRow(batch: PurchaseBatch, trx: QueryClientContract) {
    const existing = await Purchase.query({ client: trx }).where('id', batch.id).first()
    if (existing) return existing

    return Purchase.create(
      {
        id: batch.id,
        purchaseNumber: `BATCH/${batch.batchNumber}`,
        purchaseType: batch.purchaseType,
        country: batch.country,
        batchNumber: batch.batchNumber,
        exchangeRate: batch.exchangeRate,
        targetCbm: batch.targetCbm,
        grandTotalCbm: batch.grandTotalCbm,
      },
      { client: trx }
    )
  }
}
