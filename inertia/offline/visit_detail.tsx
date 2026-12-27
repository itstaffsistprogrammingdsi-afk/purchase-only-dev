import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, Pencil, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import { itemDisplayName } from '@shared/item_variant'
import type { DuplicateMatch } from '@shared/purchase_duplicate'
import AuditTimeline from './audit_timeline'
import { useConfirmDialog } from './confirm_dialog'
import { syncStatusLabel } from './sync_queue'
import type { SyncJobStatus } from './store'
import {
  assessVisitCompleteness,
  issueSummary,
  type CompletenessIssue,
  type ItemFocus,
  type VisitCompleteness,
} from './completeness'
import { backfillPhotoCopies, ensurePhotoCopy, summarizePhotoCopyStatuses } from './photo_backup'
import { sideLabel } from './photos'
import { ONLINE_MODE, webUrl } from './runtime'
import { listPhotosForItems, type LocalItem, type LocalVisit } from './store'
import { AlertModal, ScreenHeader, formatDateTime, formatMoney } from './ui'

export default function VisitDetail({
  visit,
  items,
  onEditVisit,
  onAddItem,
  onEditItem,
  onBack,
  onSubmit,
  submitting,
  syncStatus,
  syncError,
  onRetrySync,
  retryingSync,
  duplicateMatches = [],
  onConfirmDuplicate,
  onCancelDuplicate,
  onOpenDuplicate,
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
  syncStatus: SyncJobStatus
  syncError?: string | null
  onRetrySync?: () => void
  retryingSync?: boolean
  duplicateMatches?: DuplicateMatch[]
  onConfirmDuplicate?: () => void
  onCancelDuplicate?: () => void
  onOpenDuplicate?: (visitId: string) => void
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
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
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
        setError('Kelengkapan pembelian atau salinan foto tidak dapat diperiksa.')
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
  const displayedIssues = useMemo(
    () =>
      (assessment?.issues ?? []).filter(
        (issue) => issue.kind !== 'backup' && !(items.length === 0 && issue.id === 'visit:items')
      ),
    [assessment, items.length]
  )
  const incompleteItemIds = useMemo(
    () => new Set((assessment?.issues ?? []).map((issue) => issue.itemId).filter(Boolean)),
    [assessment]
  )
  const summaryLabel = !assessment
    ? 'Memeriksa…'
    : visit.submitStatus === 'finalized'
      ? 'Selesai'
      : visit.submitStatus === 'pending_review'
        ? 'Menunggu persetujuan'
        : visit.submitStatus === 'conflict' || visit.submitStatus === 'failed'
          ? 'Perlu diperbaiki'
          : ready
            ? 'Data lengkap'
            : 'Perlu dilengkapi'
  const summaryClass =
    visit.submitStatus === 'finalized' || (ready && !visit.submitStatus)
      ? ' is-ready'
      : visit.submitStatus === 'pending_review'
        ? ' is-warning'
        : visit.submitStatus === 'conflict' ||
            visit.submitStatus === 'failed' ||
            (assessment && !ready)
          ? ' is-danger'
          : ''

  const photoById = useMemo(() => new Map(photos.map((photo) => [photo.id, photo])), [photos])
  const itemById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const itemGroups = useMemo(() => {
    const groups = new Map<string, LocalItem[]>()
    for (const item of items) {
      const key = item.productId
        ? `product:${item.productId}`
        : item.productRef
          ? `ref:${item.productRef}`
          : `name:${item.name.trim().toLowerCase() || item.id}`
      const rows = groups.get(key)
      if (rows) rows.push(item)
      else groups.set(key, [item])
    }
    return [...groups.entries()].map(([key, rows]) => ({ key, items: rows }))
  }, [items])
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
        setError(`Salinan Galeri belum lengkap: ${status.reason ?? 'salinan Galeri gagal.'}`)
      }
      await refreshAssessment()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Salinan Galeri belum lengkap.')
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
          `${summary.verified} foto aman di HP, ${summary.needsBackup} belum tersalin ke Galeri.`
        )
      } else {
        setNotice(`${summary.verified} foto sudah tersalin dan terverifikasi.`)
      }
      await refreshAssessment()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Penyalinan foto ke Galeri gagal.')
    } finally {
      setBackfilling(false)
      setBackfillProgress(null)
    }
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
    if (issue.action.type === 'editVisit') return 'Ubah pembelian'
    if (issue.action.type === 'addItem') return 'Tambah barang'
    if (issue.action.type === 'backup') return 'Salin ke Galeri'
    if (issue.kind === 'photos') return 'Buka foto'
    return 'Lengkapi'
  }

  function removeVisit() {
    confirm({
      title: `Hapus pembelian "${visit.name || 'Pembelian tanpa nama'}"?`,
      description: `Pembelian beserta ${items.length} barang dan ${photos.length} foto akan dihapus dari perangkat. Salinan foto di Galeri tidak dihapus otomatis.`,
      confirmLabel: 'Hapus pembelian',
      danger: true,
      onConfirm: onDeleteVisit,
    })
  }

  return (
    <div className="field-screen">
      <ScreenHeader
        title={visit.name || 'Pembelian tanpa nama'}
        subtitle={visit.supplierName ?? 'Supplier baru'}
        onBack={onBack}
        action={
          readOnly ? undefined : (
            <button
              type="button"
              className="field-icon-button"
              onClick={onEditVisit}
              aria-label="Ubah pembelian"
            >
              <Pencil size={18} />
            </button>
          )
        }
      />

      <div className="field-step-banner">Langkah 3 dari 3 · Periksa lalu selesaikan</div>

      <div className="field-summary-card">
        <div className="field-summary-card__head">
          <span className="field-eyebrow">Ringkasan</span>
          <span className={`field-state${summaryClass}`}>{summaryLabel}</span>
        </div>
        <dl className="field-summary-list">
          <div>
            <dt>Mata uang</dt>
            <dd>
              {visit.currency}
              {visit.exchangeRate ? ` · kurs ${visit.exchangeRate}` : ''}
            </dd>
          </div>
          <div>
            <dt>Tujuan barang</dt>
            <dd>{[visit.warehouseName, visit.divisionName].filter(Boolean).join(' · ') || '-'}</dd>
          </div>
          <div>
            <dt>Terakhir diubah</dt>
            <dd>{formatDateTime(visit.updatedAt)}</dd>
          </div>
        </dl>
        {visit.notes && <p className="field-summary-note">{visit.notes}</p>}
        <div className="field-sync-inline">
          <div>
            <span className="field-eyebrow">Status pengiriman</span>
            <strong className={`field-sync-badge is-${syncStatus}`}>
              {syncStatusLabel(syncStatus)}
            </strong>
          </div>
          {syncStatus === 'failed' && onRetrySync && (
            <button
              type="button"
              className="field-button"
              onClick={onRetrySync}
              disabled={retryingSync}
            >
              {retryingSync ? 'Mencoba…' : 'Coba lagi'}
            </button>
          )}
        </div>
        {syncStatus === 'failed' && syncError && (
          <p className="field-inline-error" role="alert">
            {syncError}
          </p>
        )}
      </div>

      <section className="field-card">
        <div className="field-card__head">
          <div>
            <span className="field-eyebrow">Barang</span>
            <h3>Barang yang dibeli</h3>
          </div>
          <span className="field-count">{items.length}</span>
        </div>

        {items.length === 0 ? (
          <div className="field-empty">
            <Plus size={24} />
            <strong>Belum ada barang</strong>
            <span>Tambahkan barang yang dibeli di lokasi ini.</span>
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={onAddItem}
            >
              Tambah barang pertama
            </button>
          </div>
        ) : (
          <ul className="field-item-list">
            {itemGroups.map((group) => (
              <li key={group.key} className="field-item-group">
                {group.items.length > 1 && (
                  <div className="field-item-group__head">
                    <strong>{group.items[0].name || 'Barang baru'}</strong>
                    <span>{group.items.length} varian</span>
                  </div>
                )}
                <ul className="field-item-group__items">
                  {group.items.map((item) => {
                    const result = assessment?.items[item.id]
                    const photoCount = result?.photos.length ?? 0
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="field-item-card"
                          onClick={() => onEditItem(item.id)}
                          disabled={readOnly}
                        >
                          <span className="field-item-card__main">
                            <strong>{itemDisplayName(item.name, item.variantName)}</strong>
                            <span>
                              {item.qty} × {formatMoney(item.pricePerUnit, item.currency)}
                            </span>
                            <span className="field-item-card__meta">
                              <Camera size={13} />
                              {photoCount} foto
                            </span>
                          </span>
                          <span className="field-item-card__side">
                            {incompleteItemIds.has(item.id) ? (
                              <span className="field-warn">Belum lengkap</span>
                            ) : visit.submitStatus === 'finalized' ? (
                              <span className="field-ok">Selesai</span>
                            ) : visit.submitStatus === 'pending_review' ? (
                              <span className="field-warn">Menunggu persetujuan</span>
                            ) : (
                              <span className="field-ok">Siap</span>
                            )}
                            {!readOnly && <Pencil size={16} />}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && !readOnly && (
          <button type="button" className="field-add-button" onClick={onAddItem}>
            <Plus size={16} /> Tambah barang
          </button>
        )}
      </section>

      {!ONLINE_MODE && photos.length > 0 && (
        <section
          className={`field-card field-photo-backup-card${
            nativeBackup && backupSummary.needsBackup > 0 ? ' is-warning' : ''
          }`}
          aria-live="polite"
        >
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Foto tersimpan</span>
              <h3>
                {nativeBackup
                  ? `${backupSummary.verified} foto aman di HP / ${backupSummary.needsBackup} belum tersalin`
                  : `${backupSummary.localOnly} foto tersimpan di perangkat`}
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
                  : 'Tersimpan'}
            </span>
          </div>
          <p className="field-note">
            {nativeBackup
              ? 'Foto disalin ke Galeri lewat aplikasi dan sudah diperiksa.'
              : 'Tersimpan di perangkat ini.'}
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
                          {item ? itemDisplayName(item.name, item.variantName) : 'Barang'} ·{' '}
                          {sideLabel(photo?.side ?? '')}
                        </strong>
                        <span>{status.reason ?? 'Salinan Galeri belum lengkap.'}</span>
                      </div>
                      <button
                        type="button"
                        className="field-button"
                        onClick={() => void retryPhotoBackup(status.photoId)}
                        disabled={backfilling || busyPhotoId === status.photoId}
                      >
                        <RefreshCw size={14} /> Salin ke Galeri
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
                  ? (backfillProgress ?? 'Menyalin…')
                  : `Salin ${backupSummary.needsBackup} foto ke Galeri`}
              </button>
            </>
          )}
          {nativeBackup && backupSummary.needsBackup === 0 && (
            <div className="field-photo-backup-ok" role="status">
              <ShieldCheck size={16} /> Semua foto aman di HP dan sudah tersalin ke Galeri.
            </div>
          )}
          <button
            type="button"
            className="field-link-button"
            onClick={() => void refreshAssessment()}
            disabled={checkingBackups || backfilling}
          >
            <RefreshCw size={14} className={checkingBackups ? 'is-spinning' : undefined} /> Periksa
            ulang salinan
          </button>
        </section>
      )}

      {!readOnly && assessment && displayedIssues.length > 0 && (
        <section className="field-card field-issue-card" aria-labelledby="issues-title">
          <div className="field-card__head">
            <div>
              <span className="field-eyebrow">Perlu dilengkapi</span>
              <h3 id="issues-title">Yang masih perlu dilengkapi</h3>
            </div>
            <span className="field-count">{displayedIssues.length}</span>
          </div>
          <ul className="field-issue-list">
            {displayedIssues.map((issue) => (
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
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!readOnly && (
        <details className="field-card field-details">
          <summary className="field-details__summary">
            <span>
              <strong>Kelengkapan data</strong>
              <small>Daftar syarat sebelum dikirim</small>
            </span>
            <span className="field-count">
              {assessment
                ? `${assessment.checks.filter((check) => check.ready).length}/${assessment.checks.length}`
                : '-'}
            </span>
          </summary>
          <div className="field-details__body">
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
              {ONLINE_MODE
                ? 'Data dikirim langsung ke server saat disimpan; koneksi internet diperlukan.'
                : 'Data aman di perangkat ini dan dikirim otomatis saat online. Kamu juga bisa mengirim lebih awal lewat tab Sinkron.'}
            </p>
          </div>
        </details>
      )}

      {duplicateMatches.length > 0 && (
        <AlertModal
          className="field-duplicate-panel field-duplicate-modal"
          title="Pembelian mirip sudah ada"
          tone="warning"
          message="Data ini kemungkinan sama dengan pembelian lain. Anda tetap bisa menyelesaikan bila memang berbeda."
          primaryLabel="Tetap selesaikan"
          onPrimary={() => onConfirmDuplicate?.()}
          secondaryLabel="Batal"
          secondaryClassName="field-duplicate-cancel"
          onSecondary={() => onCancelDuplicate?.()}
          onClose={() => onCancelDuplicate?.()}
        >
          <ul className="field-duplicate-list">
            {duplicateMatches.map((match) => (
              <li key={match.visit.id}>
                <div>
                  <strong>{match.visit.name || 'Pembelian tanpa judul'}</strong>
                  <span>{match.reasons.join(' ')}</span>
                </div>
                {onOpenDuplicate && (
                  <button
                    type="button"
                    className="field-link-button"
                    onClick={() => onOpenDuplicate(match.visit.id)}
                  >
                    Buka
                  </button>
                )}
              </li>
            ))}
          </ul>
        </AlertModal>
      )}

      {visit.submitStatus === 'finalized' && (
        <section className="field-submit-card field-submit-card--success">
          <Check size={20} />
          <div>
            <strong>Pembelian selesai</strong>
            <span>{visit.submitMessage ?? 'Data offline sudah masuk ke sistem.'}</span>
          </div>
          {visit.supplierPurchaseId && navigator.onLine && (
            <button
              type="button"
              className="field-button"
              onClick={() =>
                window.location.assign(
                  webUrl(`/supplier-purchases?purchase=${visit.supplierPurchaseId}`)
                )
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
            <strong>Menunggu persetujuan produk</strong>
            <span>
              {visit.submitMessage ??
                'Produk baru sedang ditinjau. Pembelian diselesaikan otomatis setelah produk disetujui.'}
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
            {submitting ? 'Memeriksa…' : 'Periksa status'}
          </button>
        </section>
      )}

      {(visit.submitStatus === 'conflict' || visit.submitStatus === 'failed') && (
        <section className="field-submit-card field-submit-card--error">
          <div>
            <strong>Pembelian perlu diperbaiki</strong>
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
            {submitting ? 'Memproses…' : 'Coba lagi'}
          </button>
        </section>
      )}

      {!visit.submitStatus && (
        <section className="field-submit-card">
          <div>
            <strong>Selesaikan pembelian?</strong>
            <span>
              {ready
                ? 'Semua data sudah lengkap. Tekan tombol untuk mengirim dan menyelesaikan pembelian.'
                : assessment
                  ? `Masih perlu dilengkapi: ${issueSummary(assessment.issues)}`
                  : 'Memeriksa kelengkapan…'}
            </span>
          </div>
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={onSubmit}
            disabled={submitting}
          >
            {submitting ? 'Mengirim…' : 'Selesaikan Pembelian'}
          </button>
        </section>
      )}

      <AuditTimeline
        visit={visit}
        refreshKey={`${visit.updatedAt}:${syncStatus}:${items
          .map((item) => `${item.id}:${item.updatedAt}`)
          .join(',')}`}
      />

      {!readOnly && (
        <div className="field-item-actions">
          <button type="button" className="field-danger-link" onClick={removeVisit}>
            <Trash2 size={15} /> Hapus pembelian
          </button>
        </div>
      )}
      {confirmDialog}
    </div>
  )
}
