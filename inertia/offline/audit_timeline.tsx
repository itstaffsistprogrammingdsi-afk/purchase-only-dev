import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import { listAuditForVisit, type AuditLogRecord, type LocalVisit } from './store'
import { formatDateTime } from './ui'

const EVENT_LABELS: Record<string, string> = {
  visit_created: 'Pembelian dibuat',
  visit_updated: 'Data pembelian diubah',
  visit_deleted: 'Pembelian dihapus',
  item_created: 'Barang ditambahkan',
  item_updated: 'Barang diubah',
  item_deleted: 'Barang dihapus',
  photo_added: 'Foto ditambahkan',
  photo_deleted: 'Foto dihapus',
  measurement_saved: 'Pengukuran disimpan',
  sync_succeeded: 'Terkirim ke server',
  sync_failed: 'Sinkronisasi gagal',
  submit_succeeded: 'Pembelian dikirim',
  submit_failed: 'Pengiriman gagal',
  draft_discarded: 'Draft perubahan dibuang',
  draft_restored: 'Draft dipulihkan',
  backup_exported: 'Backup diekspor',
  backup_imported: 'Backup dipulihkan',
}

function eventLabel(type: string) {
  return EVENT_LABELS[type] ?? type
}

export default function AuditTimeline({
  visit,
  refreshKey,
}: {
  visit: LocalVisit
  refreshKey: string
}) {
  const [state, setState] = useState<{ rows: AuditLogRecord[]; failed: boolean } | null>(null)

  useEffect(() => {
    let active = true
    listAuditForVisit(visit.id)
      .then((next) => {
        if (active) setState({ rows: next, failed: false })
      })
      .catch(() => {
        if (active) setState({ rows: [], failed: true })
      })
    return () => {
      active = false
    }
  }, [visit.id, refreshKey])

  const rows = state?.rows ?? null
  const failed = state?.failed ?? false

  return (
    <section className="field-card field-audit-card" aria-labelledby="audit-title">
      <div className="field-card__head">
        <div>
          <span className="field-eyebrow">Riwayat</span>
          <h3 id="audit-title">Jejak perubahan</h3>
        </div>
        <Clock size={16} aria-hidden="true" />
      </div>
      {failed && <p className="field-muted-copy">Riwayat tidak dapat dibaca dari perangkat.</p>}
      {rows === null ? (
        <p className="field-muted-copy">Memuat riwayat…</p>
      ) : rows.length === 0 ? (
        <p className="field-muted-copy">
          Belum ada riwayat perubahan tercatat. Tersimpan di perangkat sejak{' '}
          {formatDateTime(visit.createdAt ?? visit.updatedAt)}.
        </p>
      ) : (
        <ol className="field-audit-timeline">
          {rows.map((row) => (
            <li key={row.id ?? `${row.type}-${row.at}`}>
              <div className="field-audit-timeline__dot" aria-hidden="true" />
              <div className="field-audit-timeline__body">
                <strong>{eventLabel(row.type)}</strong>
                {row.summary && <span>{row.summary}</span>}
                <small>
                  {formatDateTime(row.at)}
                  {row.actorName ? ` · ${row.actorName}` : ''}
                  {row.deviceId ? ` · Perangkat ${row.deviceId.slice(0, 8)}` : ''}
                </small>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
