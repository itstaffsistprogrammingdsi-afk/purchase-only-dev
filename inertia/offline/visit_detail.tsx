import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { formatCm } from '@shared/measure/units'
import { shapeLabels } from '@shared/measure/shapes'
import {
  assessVisitCompleteness,
  issueSummary,
  setPhotoGroupException,
  type CompletenessIssue,
  type ItemFocus,
  type VisitCompleteness,
} from './completeness'
import { backfillPhotoCopies, ensurePhotoCopy, summarizePhotoCopyStatuses } from './photo_backup'
import { sideLabel } from './photos'
import { listPhotosForItems, type LocalItem, type LocalVisit } from './store'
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
  setNotice,
}: {
  visit: LocalVisit
  items: LocalItem[]
  onEditVisit: () => void
  onAddItem: () => void
  onEditItem: (itemId: string, focus?: ItemFocus) => void
  onBack: () => void
  onSubmit: () => void
  submitting: boolean
  onDeleteVisit: () => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [assessmentState, setAssessmentState] = useState<{
    key: string
    value: VisitCompleteness
  } | null>(null)
  const [checkingBackups, setCheckingBackups] = useState(false)
  const [backfilling, setBackfilling] = useState(false)
  const [backfillProgress, setBackfillProgress] = useState<string | null>(null)
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null)
  const requestRef = useRef(0)
  const currentKey = `${visit.id}:${items.map((item) => item.id).join(',')}`

  const refreshAssessment = useCallback(async () => {
    const requestId = ++requestRef.current
    const key = `${visit.id}:${items.map((item) => item.id).join(',')}`
    setCheckingBackups(true)
    try {
      const rows = await listPhotosForItems(items.map((item) => item.id))
      const next = await assessVisitCompleteness(visit, items, { photos: rows })
      if (requestRef.current !== requestId) return
      setAssessmentState({ key, value: next })
    } catch {
      if (requestRef.current === requestId) {
        setError('Kelengkapan kunjungan atau cadangan foto tidak dapat diperiksa.')
      }
    } finally {
      if (requestRef.current === requestId) setCheckingBackups(false)
    }
  }, [items, setError, visit])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (!cancelled) void refreshAssessment()
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      requestRef.current += 1
    }
  }, [refreshAssessment])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshAssessment()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshAssessment])

  const assessment =
    assessmentState && assessmentState.key === currentKey ? assessmentState.value : null

  const photos = useMemo(() => assessment?.photos ?? [], [assessment])
  const photoStatuses = useMemo(() => assessment?.photoStatuses ?? [], [assessment])
  const backupSummary = useMemo(
    () =>
      assessment?.backupSummary ?? {
        total: 0,
        verified: 0,
        incomplete: 0,
        localOnly: 0,
        needsBackup: 0,
      },
    [assessment]
  )
  const nativeBackup = Boolean(assessment?.nativeBackup)
  const readOnly = visit.submitStatus === 'finalized' || visit.submitStatus === 'pending_review'
  const ready = Boolean(assessment?.ready)

  const photoById = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos])
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const problemPhotos = useMemo(
    () => photoStatuses.filter((status) => status.status === 'incomplete'),
    [photoStatuses]
  )

  async function retryPhotoBackup(photoId: string) {
    setBusyPhotoId(photoId)
    try {
      const status = await ensurePhotoCopy(photoId)
      if (status.status === 'verified') {
        setNotice('Salinan Galeri terverifikasi.')
      } else {
        setError(`Cadangan foto belum lengkap: ${status.reason ?? 'salinan Galeri gagal.'}`)
      }
      await refreshAssessment()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Cadangan foto belum lengkap.')
    } finally {
      setBusyPhotoId(null)
    }
  }

  async function backfillPhotos(photoIds?: string[]) {
    const ids = photoIds && photoIds.length > 0 ? photoIds : photos.map((photo) => photo.id)
    if (ids.length === 0) return
    setBackfilling(true)
    setBackfillProgress(null)
    try {
      const results = await backfillPhotoCopies(ids, (progress) => {
        setBackfillProgress(`${progress.current}/${progress.total} foto diproses…`)
      })
      const summary = summarizePhotoCopyStatuses(results)
      if (summary.needsBackup > 0) {
        setError(
          `${summary.verified} foto aman di HP, ${summary.needsBackup} masih perlu cadangan.`
        )
      } else {
        setNotice(`${summary.verified} foto sudah punya dua salinan terverifikasi.`)
      }
      await refreshAssessment()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Backfill cadangan foto gagal.')
    } finally {
      setBackfilling(false)
      setBackfillProgress(null)
    }
  }

  async function markContinueWithoutPhoto(issue: CompletenessIssue) {
    if (!issue.itemId || !issue.group) return
    const confirmed = window.confirm(
      'Lanjut tanpa foto untuk kelompok ini? Status item tetap “Perlu foto”; Anda tetap harus mengisi dimensi secara manual.'
    )
    if (!confirmed) return
    await setPhotoGroupException(issue.itemId, issue.group, true)
    setNotice('Ditandai lanjut tanpa foto. Status item tetap “Perlu foto”.')
    await refreshAssessment()
  }

  function runIssueAction(issue: CompletenessIssue) {
    if (issue.action.type === 'editVisit') {
      onEditVisit()
      return
    }
    if (issue.action.type === 'addItem') {
      onAddItem()
      return
    }
    if (issue.action.type === 'backup') {
      void backfillPhotos(issue.action.photoIds)
      return
    }
    onEditItem(issue.action.itemId, issue.action.focus)
  }

  function issueActionLabel(issue: CompletenessIssue) {
    if (issue.action.type === 'editVisit') return 'Ubah kunjungan'
    if (issue.action.type === 'addItem') return 'Tambah item'
    if (issue.action.type === 'backup') return 'Cadangkan'
    if (issue.kind === 'photos') return 'Buka foto'
    if (issue.kind === 'stale') return 'Ukur ulang / perbaiki'
    if (issue.kind === 'dimensions') return 'Isi dimensi'
    return 'Lengkapi'
  }

  async function removeVisit() {
    if (
      !window.confirm(
        `Hapus kunjungan "${visit.name}" beserta ${items.length} item dan ${photos.length} foto dari draft? Salinan foto di Galeri tidak dihapus otomatis.`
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
          <span
            className={`field-state${
              ready ? ' is-ready' : assessment && assessment.issues.length > 0 ? ' is-danger' : ''
            }`}
          >
            {!assessment ? 'Memeriksa…' : ready ? 'Siap sync' : 'Perlu dilengkapi'}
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

      {photos.length > 0 && (
        <section
          className={`field-card field-photo-backup-card${
            nativeBackup && backupSummary.needsBackup > 0 ? ' is-warning' : ''
          }`}
          aria-live="polite"
        >
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Cadangan foto</span>
              <h3>
                {nativeBackup
                  ? `${backupSummary.verified} foto aman di HP / ${backupSummary.needsBackup} perlu cadangan`
                  : `${backupSummary.localOnly} foto tersimpan di draft perangkat`}
              </h3>
            </div>
            <span
              className={`field-state${
                nativeBackup && backupSummary.needsBackup === 0 ? ' is-ready' : ''
              }`}
            >
              {checkingBackups
                ? 'Memeriksa…'
                : nativeBackup
                  ? backupSummary.needsBackup === 0
                    ? 'Lengkap'
                    : 'Belum lengkap'
                  : 'PWA'}
            </span>
          </div>
          <p className="field-note">
            {nativeBackup
              ? 'Status aman hanya tampil setelah record database dan file di Pictures/Pembelian Lapangan dibaca ulang dan terbukti valid.'
              : 'PWA menyimpan Blob di database draft. Bila browser mengunduh file ke folder Download, lokasi itu tidak dapat diverifikasi otomatis oleh aplikasi.'}
          </p>
          {nativeBackup && problemPhotos.length > 0 && (
            <>
              <div className="field-photo-backup-problems">
                {problemPhotos.map((status) => {
                  const photo = photoById.get(status.photoId)
                  const item = photo ? itemById.get(photo.itemId) : undefined
                  return (
                    <div key={status.photoId} className="field-photo-backup-problem">
                      <div>
                        <strong>
                          {item?.name || 'Item'} · {sideLabel(photo?.side ?? '')}
                        </strong>
                        <span>{status.reason ?? 'Salinan galeri belum lengkap.'}</span>
                      </div>
                      <button
                        type="button"
                        className="field-button"
                        onClick={() => void retryPhotoBackup(status.photoId)}
                        disabled={backfilling || busyPhotoId === status.photoId}
                      >
                        <RefreshCw size={14} /> Cadangkan
                      </button>
                    </div>
                  )
                })}
              </div>
              <button
                type="button"
                className="field-button field-button--primary field-photo-backup-all"
                onClick={() => void backfillPhotos()}
                disabled={backfilling || checkingBackups}
              >
                <ShieldCheck size={15} />
                {backfilling
                  ? (backfillProgress ?? 'Mencadangkan…')
                  : `Cadangkan ${backupSummary.needsBackup} foto bermasalah`}
              </button>
            </>
          )}
          {nativeBackup && backupSummary.needsBackup === 0 && (
            <div className="field-photo-backup-ok" role="status">
              <ShieldCheck size={16} /> Semua foto punya dua salinan terverifikasi di HP ini.
            </div>
          )}
          <button
            type="button"
            className="field-link-button"
            onClick={() => void refreshAssessment()}
            disabled={checkingBackups || backfilling}
          >
            <RefreshCw size={14} className={checkingBackups ? 'is-spinning' : undefined} /> Periksa
            ulang cadangan
          </button>
        </section>
      )}

      {!readOnly && assessment && assessment.issues.length > 0 && (
        <section className="field-card field-issue-card" aria-labelledby="issues-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Perlu dilengkapi</span>
              <h3 id="issues-title">Pekerjaan sebelum finalisasi</h3>
            </div>
            <span className="field-count">{assessment.issues.length}</span>
          </div>
          <ul className="field-issue-list">
            {assessment.issues.map((issue) => (
              <li key={issue.id} className={`field-issue-item is-${issue.kind}`}>
                <div className="field-issue-item__copy">
                  <strong>{issue.label}</strong>
                  {issue.detail && <span>{issue.detail}</span>}
                </div>
                <div className="field-issue-item__actions">
                  <button
                    type="button"
                    className="field-button"
                    onClick={() => runIssueAction(issue)}
                    disabled={backfilling || busyPhotoId === issue.photoId}
                  >
                    {issueActionLabel(issue)}
                  </button>
                  {issue.kind === 'photos' && issue.action.type === 'item' && (
                    <button
                      type="button"
                      className="field-link-button"
                      onClick={() => void markContinueWithoutPhoto(issue)}
                    >
                      Lanjut tanpa foto
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="field-photo-hint">
            Foto yang hilang adalah pekerjaan lapangan: setelah meninggalkan pemasok sisi itu
            mungkin tidak bisa difoto lagi. Jika memilih lanjut tanpa foto, status item tetap “Perlu
            foto” dan dimensi harus diisi manual.
          </p>
        </section>
      )}

      <section className="field-card">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Kelengkapan</span>
            <h3>Checklist sebelum sync</h3>
          </div>
          <span className="field-count">
            {assessment
              ? `${assessment.checks.filter((check) => check.ready).length}/${assessment.checks.length}`
              : '—'}
          </span>
        </div>
        <ul className="field-checklist">
          {(assessment?.checks ?? []).map((check) => (
            <li key={check.id} className={check.ready ? 'is-ready' : undefined}>
              <span className="field-checklist__icon">
                {check.ready ? <Check size={13} /> : <span />}
              </span>
              {check.label}
            </li>
          ))}
        </ul>
        <p className="field-photo-hint">
          Sinkronkan draft tetap mengirim data parsial sebagai cadangan saat online. Finalisasi
          menunggu checklist lokal lengkap dan validasi server tetap otoritatif.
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
                ? 'Semua pekerjaan wajib sudah lengkap. Finalisasi akan membuat pembelian final di server.'
                : assessment
                  ? `Masih perlu dilengkapi: ${issueSummary(assessment.issues)}`
                  : 'Memeriksa kelengkapan…'}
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
            {items.map((item) => {
              const result = assessment?.items[item.id]
              const photoCount = result?.photos.length ?? 0
              const status = result?.completeness.status
              const badge =
                status === 'needs_remeasure'
                  ? 'Perlu ukur ulang'
                  : status === 'needs_photo'
                    ? result?.completeness.photoStatus === 'excepted'
                      ? 'Perlu foto (tanpa foto)'
                      : 'Perlu foto'
                    : status === 'needs_dimensions'
                      ? 'Dimensi kurang'
                      : status === 'complete'
                        ? 'Siap'
                        : dimensionsComplete(item)
                          ? 'Dimensi ok'
                          : 'Dimensi kurang'
              const badgeReady = status === 'complete'
              return (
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
                        {photoCount} foto
                        {result && (
                          <>
                            {' '}
                            · {shapeLabels[result.shape]}
                            {result.completeness.missingPhotoGroups.length > 0 &&
                              ` · perlu ${result.completeness.missingPhotoGroups
                                .map((group) => group.map((side) => sideLabel(side)).join('/'))
                                .join(', ')}`}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="field-item-card__side">
                      <span className={badgeReady ? 'field-ok' : 'field-warn'}>{badge}</span>
                      {!readOnly && <Pencil size={16} />}
                    </span>
                  </button>
                </li>
              )
            })}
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
