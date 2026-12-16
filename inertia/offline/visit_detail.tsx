import { useEffect, useMemo, useState } from 'react'
import { Camera, Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { formatCm } from '@shared/measure/units'
import { listPhotosForItems, type LocalItem, type LocalPhoto, type LocalVisit } from './store'
import { ScreenHeader, formatDate, formatDateTime, formatMoney } from './ui'

function dimensionsLabel(item: LocalItem) {
  if (item.diameterMm) return `⌀ ${formatCm(item.diameterMm)} cm`
  const parts = [item.lengthMm, item.widthMm, item.heightMm]
    .filter((value): value is number => typeof value === 'number' && value > 0)
    .map((value) => formatCm(value))
  return parts.length > 0 ? `${parts.join(' × ')} cm` : 'Dimensi belum diisi'
}

function dimensionsComplete(item: LocalItem) {
  if (typeof item.diameterMm === 'number' && item.diameterMm > 0) return true
  return [item.lengthMm, item.widthMm, item.heightMm].every(
    (value) => typeof value === 'number' && value > 0
  )
}

export default function VisitDetail({
  visit,
  items,
  onEditVisit,
  onAddItem,
  onEditItem,
  onBack,
  onSubmit,
  submitting,
  onDeleteVisit,
  setError,
}: {
  visit: LocalVisit
  items: LocalItem[]
  onEditVisit: () => void
  onAddItem: () => void
  onEditItem: (itemId: string) => void
  onBack: () => void
  onSubmit: () => void
  submitting: boolean
  onDeleteVisit: () => void
  setError: (message: string | null) => void
}) {
  const [photos, setPhotos] = useState<LocalPhoto[]>([])

  useEffect(() => {
    let active = true
    listPhotosForItems(items.map((item) => item.id))
      .then((rows) => {
        if (active) setPhotos(rows)
      })
      .catch(() => setError('Foto lokal tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [items, setError])

  const photoCountByItem = useMemo(() => {
    const counts = new Map<string, number>()
    for (const photo of photos) {
      counts.set(photo.itemId, (counts.get(photo.itemId) ?? 0) + 1)
    }
    return counts
  }, [photos])

  const completeness = useMemo(() => {
    const checks = [
      { label: 'Batch terisi', ready: Boolean(visit.batchNumber) },
      { label: 'Supplier terisi', ready: Boolean(visit.supplierName) },
      { label: 'Invoice supplier terisi', ready: Boolean(visit.supplierInvoiceNumber) },
      {
        label: 'Kurs terisi bila non-IDR',
        ready: visit.currency === 'IDR' || Boolean(visit.exchangeRate),
      },
      { label: 'Tujuan default terisi', ready: Boolean(visit.warehouseId && visit.divisionId) },
      { label: 'Minimal satu item', ready: items.length > 0 },
      {
        label: 'Dimensi item lengkap',
        ready: items.length > 0 && items.every(dimensionsComplete),
      },
      {
        label: 'Gudang & divisi item lengkap',
        ready: items.every((item) => Boolean(item.targetWarehouseId && item.targetDivisionId)),
      },
    ]
    return checks
  }, [items, visit])

  const ready = completeness.every((check) => check.ready)
  const readOnly = visit.submitStatus === 'finalized' || visit.submitStatus === 'pending_review'

  async function removeVisit() {
    if (
      !window.confirm(
        `Hapus kunjungan "${visit.name}" beserta ${items.length} item dan ${photos.length} foto?`
      )
    ) {
      return
    }
    onDeleteVisit()
  }

  return (
    <div className="field-screen">
      <ScreenHeader
        title={visit.name || 'Kunjungan tanpa nama'}
        subtitle={`${visit.batchNumber ?? 'Batch baru'} · ${visit.supplierName ?? 'Supplier baru'}`}
        onBack={onBack}
        action={
          readOnly ? undefined : (
            <button
              type="button"
              className="field-icon-button"
              onClick={onEditVisit}
              aria-label="Ubah kunjungan"
            >
              <Pencil size={18} />
            </button>
          )
        }
      />

      <div className="field-summary-card">
        <div className="field-summary-card__head">
          <span className="field-eyebrow">Draft lokal</span>
          <span className={`field-state${ready ? ' is-ready' : ''}`}>
            {ready ? 'Siap sync' : 'Belum lengkap'}
          </span>
        </div>
        <dl className="field-summary-list">
          <div>
            <dt>Invoice</dt>
            <dd>{visit.supplierInvoiceNumber ?? '—'}</dd>
          </div>
          <div>
            <dt>Tanggal invoice</dt>
            <dd>{formatDate(visit.invoiceDate)}</dd>
          </div>
          <div>
            <dt>Mata uang</dt>
            <dd>
              {visit.currency}
              {visit.exchangeRate ? ` · kurs ${visit.exchangeRate}` : ''}
            </dd>
          </div>
          <div>
            <dt>Tujuan default</dt>
            <dd>{[visit.warehouseName, visit.divisionName].filter(Boolean).join(' · ') || '—'}</dd>
          </div>
          <div>
            <dt>Terakhir diubah</dt>
            <dd>{formatDateTime(visit.updatedAt)}</dd>
          </div>
        </dl>
        {visit.notes && <p className="field-summary-note">{visit.notes}</p>}
      </div>

      <section className="field-card">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Kelengkapan</span>
            <h3>Checklist sebelum sync</h3>
          </div>
          <span className="field-count">
            {completeness.filter((check) => check.ready).length}/{completeness.length}
          </span>
        </div>
        <ul className="field-checklist">
          {completeness.map((check) => (
            <li key={check.label} className={check.ready ? 'is-ready' : undefined}>
              <span className="field-checklist__icon">
                {check.ready ? <Check size={13} /> : <span />}
              </span>
              {check.label}
            </li>
          ))}
        </ul>
        <p className="field-photo-hint">
          Foto bersifat kondisional dan tidak masuk checklist wajib. Draft tetap aman di perangkat
          dan bisa disinkronkan saat online; finalisasi menunggu checklist lengkap.
        </p>
      </section>

      {visit.submitStatus === 'finalized' && (
        <section className="field-submit-card field-submit-card--success">
          <Check size={20} />
          <div>
            <strong>Pembelian final dibuat</strong>
            <span>{visit.submitMessage ?? 'Data offline sudah masuk ke pembelian.'}</span>
          </div>
          {visit.supplierPurchaseId && navigator.onLine && (
            <button
              type="button"
              className="field-button"
              onClick={() =>
                window.location.assign(`/supplier-purchases?purchase=${visit.supplierPurchaseId}`)
              }
            >
              Buka pembelian
            </button>
          )}
        </section>
      )}

      {visit.submitStatus === 'pending_review' && (
        <section className="field-submit-card field-submit-card--warning">
          <div>
            <strong>Menunggu review produk</strong>
            <span>
              {visit.submitMessage ??
                'Produk baru sedang ditinjau. Finalisasi berlanjut otomatis setelah disetujui.'}
            </span>
            {visit.submitBlockers && visit.submitBlockers.length > 0 && (
              <ul>
                {visit.submitBlockers.map((blocker) => (
                  <li
                    key={`${blocker.type}-${blocker.itemId ?? blocker.requestId ?? blocker.message}`}
                  >
                    {blocker.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="field-button" onClick={onSubmit} disabled={submitting}>
            {submitting ? 'Memeriksa…' : 'Cek status'}
          </button>
        </section>
      )}

      {(visit.submitStatus === 'conflict' || visit.submitStatus === 'failed') && (
        <section className="field-submit-card field-submit-card--error">
          <div>
            <strong>Finalisasi belum selesai</strong>
            <span>{visit.submitMessage ?? 'Ada data yang perlu diperbaiki.'}</span>
            {visit.submitBlockers && visit.submitBlockers.length > 0 && (
              <ul>
                {visit.submitBlockers.map((blocker) => (
                  <li
                    key={`${blocker.type}-${blocker.itemId ?? blocker.requestId ?? blocker.message}`}
                  >
                    {blocker.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="field-button" onClick={onSubmit} disabled={submitting}>
            {submitting ? 'Memproses…' : 'Coba finalisasi lagi'}
          </button>
        </section>
      )}

      {!visit.submitStatus && (
        <section className="field-submit-card">
          <div>
            <strong>Selesaikan offline?</strong>
            <span>
              {ready
                ? 'Data wajib sudah lengkap. Finalisasi akan membuat pembelian final di server.'
                : 'Lengkapi checklist di atas sebelum finalisasi.'}
            </span>
          </div>
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={onSubmit}
            disabled={!ready || submitting}
          >
            {submitting ? 'Menyinkronkan…' : 'Selesaikan offline'}
          </button>
        </section>
      )}

      <section className="field-card">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Item</span>
            <h3>Barang pada kunjungan</h3>
          </div>
          <span className="field-count">{items.length}</span>
        </div>

        {items.length === 0 ? (
          <div className="field-empty">
            <Plus size={24} />
            <strong>Belum ada item</strong>
            <span>Tambahkan barang yang dibeli di lokasi ini.</span>
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={onAddItem}
            >
              Tambah item pertama
            </button>
          </div>
        ) : (
          <ul className="field-item-list">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="field-item-card"
                  onClick={() => onEditItem(item.id)}
                  disabled={readOnly}
                >
                  <span className="field-item-card__main">
                    <strong>{item.name || 'Item baru'}</strong>
                    <span>
                      {item.qty} × {formatMoney(item.pricePerUnit, item.currency)} ·{' '}
                      {dimensionsLabel(item)}
                    </span>
                    <span className="field-item-card__meta">
                      <Camera size={13} />
                      {photoCountByItem.get(item.id) ?? 0} foto
                    </span>
                  </span>
                  <span className="field-item-card__side">
                    <span className={dimensionsComplete(item) ? 'field-ok' : 'field-warn'}>
                      {dimensionsComplete(item) ? 'Dimensi ok' : 'Dimensi kurang'}
                    </span>
                    {!readOnly && <Pencil size={16} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && !readOnly && (
          <button type="button" className="field-add-button" onClick={onAddItem}>
            <Plus size={16} /> Tambah item
          </button>
        )}
      </section>

      {!readOnly && (
        <div className="field-item-actions">
          <button type="button" className="field-danger-link" onClick={removeVisit}>
            <Trash2 size={15} /> Hapus kunjungan
          </button>
        </div>
      )}
    </div>
  )
}
