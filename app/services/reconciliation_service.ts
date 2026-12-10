import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import PurchaseReconciliationRun from '#models/purchase_reconciliation_run'
import PurchaseReconciliationException from '#models/purchase_reconciliation_exception'
import PurchaseAuditService from '#services/purchase_audit_service'
import type User from '#models/user'
import {
  ReconciliationExceptionStatus,
  ReconciliationExceptionType,
  ReconciliationRunStatus,
} from '#types/enums'

export class ReconciliationError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

type DetailCheckRow = {
  id: string
  purchase_id: string | null
  ordered_qty: string
  received_qty: string
  stored_qty: string
  target_warehouse_id: string | null
  target_division_id: string | null
}

type ExceptionCandidate = {
  type: ReconciliationExceptionType
  orderedQty: number
  receivedQty: number
  storedQty: number
  varianceQty: number
}

function numberValue(value: string | number | null | undefined) {
  const number = Number(value ?? 0)
  return Number.isFinite(number) ? number : 0
}

export function deriveExceptionCandidates(row: DetailCheckRow): ExceptionCandidate[] {
  const orderedQty = numberValue(row.ordered_qty)
  const receivedQty = numberValue(row.received_qty)
  const storedQty = numberValue(row.stored_qty)
  const candidates: ExceptionCandidate[] = []

  if (receivedQty > orderedQty) {
    candidates.push({
      type: ReconciliationExceptionType.over_receipt,
      orderedQty,
      receivedQty,
      storedQty,
      varianceQty: receivedQty - orderedQty,
    })
  }

  if (receivedQty > storedQty) {
    candidates.push({
      type: ReconciliationExceptionType.storage_gap,
      orderedQty,
      receivedQty,
      storedQty,
      varianceQty: receivedQty - storedQty,
    })
  }

  if (!row.purchase_id) {
    candidates.push({
      type: ReconciliationExceptionType.missing_bridge,
      orderedQty,
      receivedQty,
      storedQty,
      varianceQty: 0,
    })
  }

  if (!row.target_warehouse_id || !row.target_division_id) {
    candidates.push({
      type: ReconciliationExceptionType.missing_master,
      orderedQty,
      receivedQty,
      storedQty,
      varianceQty: 0,
    })
  }

  return candidates
}

export default class ReconciliationService {
  static async listRuns() {
    const runs = await PurchaseReconciliationRun.query()
      .preload('starter')
      .orderBy('startedAt', 'desc')
      .limit(100)

    if (runs.length === 0) return []

    const counts = await db
      .from('purchase_reconciliation_exceptions')
      .whereIn(
        'run_id',
        runs.map((run) => run.id)
      )
      .select('run_id', 'status')
      .count('* as total')
      .groupBy('run_id', 'status')

    const byRun = new Map<string, { total: number; open: number }>()
    for (const row of counts) {
      const current = byRun.get(row.run_id) ?? { total: 0, open: 0 }
      current.total += Number(row.total)
      if (row.status === 'open') current.open += Number(row.total)
      byRun.set(row.run_id, current)
    }

    return runs.map((run) => ({
      ...run.serialize(),
      exceptionsCount: byRun.get(run.id)?.total ?? 0,
      openCount: byRun.get(run.id)?.open ?? 0,
    }))
  }

  static async runDetail(runId: string) {
    const run = await PurchaseReconciliationRun.query()
      .where('id', runId)
      .preload('starter')
      .preload('exceptions', (query) => {
        query
          .preload('purchaseDetail', (detail) => detail.preload('product'))
          .preload('owner')
          .orderBy('createdAt', 'asc')
      })
      .first()

    if (!run) throw new ReconciliationError('Rekonsiliasi tidak ditemukan', 404)
    return run
  }

  static async run(actor: User) {
    const now = DateTime.now().setZone('Asia/Jakarta')

    return db.transaction(async (trx) => {
      const run = await PurchaseReconciliationRun.create(
        {
          runDate: now.startOf('day'),
          cutoffAt: now,
          startedBy: actor.id,
          startedAt: now,
          status: ReconciliationRunStatus.running,
        },
        { client: trx }
      )

      const result = await trx.rawQuery<{ rows: DetailCheckRow[] }>(
        `
          SELECT
            pd.id,
            pd.purchase_id,
            pd.qty::text AS ordered_qty,
            COALESCE(receipt.received_qty, 0)::text AS received_qty,
            COALESCE(storage.stored_qty, 0)::text AS stored_qty,
            pd.target_warehouse_id,
            pd.target_division_id
          FROM purchase_details pd
          JOIN supplier_purchases sp ON sp.id = pd.supplier_purchase_id
          LEFT JOIN LATERAL (
            SELECT SUM(ii.received_qty) AS received_qty
            FROM inbound_items ii
            WHERE ii.purchase_detail_id = pd.id
          ) receipt ON true
          LEFT JOIN LATERAL (
            SELECT COUNT(*) AS stored_qty
            FROM stock_units su
            WHERE su.purchase_detail_id = pd.id
              AND su.stored_at IS NOT NULL
          ) storage ON true
          WHERE sp.status = 'finalized'
            AND COALESCE(sp.finalized_at, sp.created_at) <= ?
        `,
        [now.toSQL()!]
      )

      const summaryByType: Record<string, number> = {}
      let exceptionsFound = 0
      let updated = 0

      for (const row of result.rows) {
        for (const candidate of deriveExceptionCandidates(row)) {
          const existing = await trx
            .from('purchase_reconciliation_exceptions')
            .where('purchase_detail_id', row.id)
            .where('exception_type', candidate.type)
            .whereIn('status', ['open', 'acknowledged'])
            .first()

          const values = {
            run_id: run.id,
            ordered_qty: candidate.orderedQty,
            received_qty: candidate.receivedQty,
            stored_qty: candidate.storedQty,
            variance_qty: candidate.varianceQty,
            updated_at: now.toSQL(),
          }

          if (existing) {
            await trx
              .from('purchase_reconciliation_exceptions')
              .where('id', existing.id)
              .update(values)
            updated++
          } else {
            await trx.table('purchase_reconciliation_exceptions').insert({
              ...values,
              purchase_detail_id: row.id,
              exception_type: candidate.type,
              status: ReconciliationExceptionStatus.open,
              created_at: now.toSQL(),
            })
          }

          exceptionsFound++
          summaryByType[candidate.type] = (summaryByType[candidate.type] ?? 0) + 1
        }
      }

      const summary = {
        detailsChecked: result.rows.length,
        exceptionsFound,
        carriedForward: updated,
        byType: summaryByType,
      }

      await trx.from('purchase_reconciliation_runs').where('id', run.id).update({
        status: ReconciliationRunStatus.completed,
        completed_at: now.toSQL(),
        summary,
        updated_at: now.toSQL(),
      })

      await PurchaseAuditService.record(
        {
          actorUserId: actor.id,
          action: 'reconciliation.run',
          resourceType: 'purchase_reconciliation_run',
          resourceId: run.id,
          newValues: summary,
        },
        trx
      )

      const completed = await PurchaseReconciliationRun.find(run.id, { client: trx })
      return completed ?? run
    })
  }

  static async acknowledge(actor: User, exceptionId: string) {
    const exception = await PurchaseReconciliationException.find(exceptionId)
    if (!exception) throw new ReconciliationError('Pengecualian tidak ditemukan', 404)

    exception.status = ReconciliationExceptionStatus.acknowledged
    exception.acknowledgedBy = actor.id
    exception.acknowledgedAt = DateTime.now()
    await exception.save()

    await PurchaseAuditService.record({
      actorUserId: actor.id,
      action: 'reconciliation.exception_acknowledged',
      resourceType: 'purchase_reconciliation_exception',
      resourceId: exception.id,
      oldValues: { status: 'open' },
      newValues: { status: exception.status },
    })

    return exception
  }

  static async resolve(actor: User, exceptionId: string, notes?: string) {
    if (!notes?.trim()) {
      throw new ReconciliationError('Catatan penyelesaian wajib diisi')
    }

    const exception = await PurchaseReconciliationException.find(exceptionId)
    if (!exception) throw new ReconciliationError('Pengecualian tidak ditemukan', 404)

    exception.status = ReconciliationExceptionStatus.resolved
    exception.resolvedBy = actor.id
    exception.resolvedAt = DateTime.now()
    exception.resolutionNotes = notes.trim()
    await exception.save()

    await PurchaseAuditService.record({
      actorUserId: actor.id,
      action: 'reconciliation.exception_resolved',
      resourceType: 'purchase_reconciliation_exception',
      resourceId: exception.id,
      oldValues: { status: 'acknowledged' },
      newValues: { status: exception.status, notes: exception.resolutionNotes },
    })

    return exception
  }
}
