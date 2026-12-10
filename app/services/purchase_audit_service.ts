import type { HttpContext } from '@adonisjs/core/http'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
import PurchaseAuditEvent from '#models/purchase_audit_event'

export type AuditInput = {
  actorUserId?: string | null
  action: string
  resourceType: string
  resourceId?: string | null
  oldValues?: Record<string, unknown> | null
  newValues?: Record<string, unknown> | null
  requestId?: string | null
  ipAddress?: string | null
}

/**
 * Writes the generic Purchase audit trail. `purchasing_audit_logs` already
 * exists but is scoped to a single supplier purchase, so it cannot record
 * approvals, marking codes, payments, or reconciliation actions.
 */
export default class PurchaseAuditService {
  static async record(input: AuditInput, client?: QueryClientContract) {
    return PurchaseAuditEvent.create(
      {
        actorUserId: input.actorUserId ?? null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId ?? null,
        oldValues: input.oldValues ?? null,
        newValues: input.newValues ?? null,
        requestId: input.requestId ?? null,
        ipAddress: input.ipAddress ?? null,
      },
      client ? { client } : undefined
    )
  }

  static fromContext(ctx: HttpContext, input: Omit<AuditInput, 'actorUserId' | 'ipAddress'>) {
    return this.record({
      ...input,
      actorUserId: ctx.auth.user?.id ?? null,
      ipAddress: ctx.request.ip(),
    })
  }
}
