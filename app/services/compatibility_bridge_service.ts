import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseBatch from '#models/purchase_batch'
import Purchase from '#models/purchase'
import PurchaseAuditService from '#services/purchase_audit_service'
import type { PurchaseType } from '#types/enums'
import type User from '#models/user'

export class BatchConflictError extends Error {
  constructor(
    message: string,
    public status: number = 409
  ) {
    super(message)
  }
}

export type CreateBatchInput = {
  batchNumber?: string
  purchaseType: PurchaseType
  countries?: string[]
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

  static normalizeCountries(input: CreateBatchInput) {
    const codes = input.countries ?? []
    return [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))]
  }

  static async createBatch(actor: User, input: CreateBatchInput) {
    const batchNumber = input.batchNumber?.trim() || this.generateBatchNumber()
    const countries = this.normalizeCountries(input)

    try {
      return await db.transaction(async (trx) => {
        const id = crypto.randomUUID()

        const batch = await PurchaseBatch.create(
          {
            id,
            batchNumber,
            purchaseType: input.purchaseType,
            country: countries[0] ?? null,
            countries,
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
            country: countries[0] ?? null,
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
              countries,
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

  static async updateBatch(actor: User, batchId: string, input: CreateBatchInput) {
    const countries = this.normalizeCountries(input)

    return db.transaction(async (trx) => {
      const batch = await PurchaseBatch.query({ client: trx })
        .where('id', batchId)
        .forUpdate()
        .first()

      if (!batch) throw new BatchConflictError('Batch not found', 404)

      const purchaseCount = await trx
        .from('supplier_purchases')
        .where('purchase_batch_id', batchId)
        .count('* as total')
      if (Number(purchaseCount[0].total) > 0) {
        throw new BatchConflictError('Batch already has supplier purchases and cannot be edited')
      }

      const batchNumber = input.batchNumber?.trim() || batch.batchNumber

      batch.batchNumber = batchNumber
      batch.purchaseType = input.purchaseType
      batch.country = countries[0] ?? null
      batch.countries = countries
      batch.departureDate = input.departureDate ? DateTime.fromISO(input.departureDate) : null
      batch.exchangeRate = input.exchangeRate !== undefined ? String(input.exchangeRate) : null
      batch.targetCbm = String(input.targetCbm ?? 0)
      await batch.save()

      await trx
        .from('purchases')
        .where('id', batchId)
        .update({
          purchase_number: `BATCH/${batchNumber}`,
          batch_number: batchNumber,
          purchase_type: input.purchaseType,
          country: countries[0] ?? null,
          exchange_rate: input.exchangeRate !== undefined ? String(input.exchangeRate) : null,
          target_cbm: String(input.targetCbm ?? 0),
          updated_at: new Date(),
        })

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_batch.updated',
          resourceType: 'purchase_batch',
          resourceId: batchId,
          newValues: { batchNumber, purchaseType: input.purchaseType, countries },
        },
        trx
      )

      return batch
    })
  }

  /**
   * Deleting a batch also deletes its compatibility row. The check for details
   * matters because `purchase_details.purchase_id` cascades on delete, and the
   * warehouse may already depend on those rows.
   */
  static async deleteBatch(actor: User, batchId: string) {
    return db.transaction(async (trx) => {
      const batch = await PurchaseBatch.query({ client: trx })
        .where('id', batchId)
        .forUpdate()
        .first()

      if (!batch) throw new BatchConflictError('Batch not found', 404)

      const [purchaseCount, detailCount] = await Promise.all([
        trx.from('supplier_purchases').where('purchase_batch_id', batchId).count('* as total'),
        trx.from('purchase_details').where('purchase_id', batchId).count('* as total'),
      ])

      if (Number(purchaseCount[0].total) > 0 || Number(detailCount[0].total) > 0) {
        throw new BatchConflictError('Batch already has purchases or details and cannot be deleted')
      }

      await trx.from('purchases').where('id', batchId).delete()
      await trx.from('purchase_batches').where('id', batchId).delete()

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'purchase_batch.deleted',
          resourceType: 'purchase_batch',
          resourceId: batchId,
          oldValues: { batchNumber: batch.batchNumber },
        },
        trx
      )
    })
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
