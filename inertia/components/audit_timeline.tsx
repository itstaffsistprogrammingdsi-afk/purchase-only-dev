import { formatDateTime } from '@shared/format'
import { auditActionLabel, auditResourceLabel } from '~/lib/audit_labels'

export type AuditEventRow = {
  id: string
  action: string
  resourceType: string
  resourceId: string | null
  createdAt: string
  actor?: { username: string; fullName: string | null } | null
  oldValues?: Record<string, unknown> | null
  newValues?: Record<string, unknown> | null
}

export default function AuditTimeline({ events }: { events: AuditEventRow[] }) {
  if (events.length === 0) {
    return <p className="muted">Belum ada riwayat audit untuk purchase ini.</p>
  }

  return (
    <ol className="audit-timeline">
      {events.map((event) => {
        const changes = event.newValues ?? event.oldValues
        return (
          <li className="audit-timeline__item" key={event.id}>
            <span className="audit-timeline__dot" aria-hidden="true" />
            <div className="audit-timeline__body">
              <div className="audit-timeline__head">
                <strong>{auditActionLabel(event.action)}</strong>
                <span className="muted tabular">{formatDateTime(event.createdAt)}</span>
              </div>
              <p className="audit-timeline__meta">
                {event.actor?.fullName ?? event.actor?.username ?? 'Sistem'} ·{' '}
                {auditResourceLabel(event.resourceType)}
                {event.resourceId ? ` · ${event.resourceId.slice(0, 8)}` : ''}
              </p>
              {changes && (
                <details className="audit-timeline__changes">
                  <summary>Lihat rincian teknis</summary>
                  <pre>{JSON.stringify(changes, null, 2)}</pre>
                </details>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
