import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react'
import {
  DOCUMENTATION_SIDE,
  EXTRA_PHOTO_SIDES,
  PRIMARY_PHOTO_SIDES,
  compressImage,
  formatPhotoSize,
  sha256Hex,
  sideLabel,
  type PhotoSide,
  type PhotoSideEntry,
  type UploadSide,
} from './photos'
import {
  deletePhoto,
  listPhotos,
  savePhoto,
  touchVisit,
  type LocalPhoto,
  type PhotoScope,
} from './store'
import {
  attemptWebDownloadCopy,
  ensurePhotoCopy,
  isNativePhotoBackupAvailable,
  summarizePhotoCopyStatuses,
  verifyPhotoCopies,
  type PhotoBackupStatus,
} from './photo_backup'
import CameraCapture, { type CapturedImage } from './camera_capture'
import { useConfirmDialog } from './confirm_dialog'
import { useDialogFocus } from './dialog_focus'
import { ONLINE_MODE } from './runtime'

function useObjectUrl(blob?: Blob) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob])

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  return url
}

function photoMatchesScope(photo: LocalPhoto, scope: PhotoScope) {
  return (photo.photoScope ?? 'product') === scope
}

export function backupStatusLabel(status?: PhotoBackupStatus) {
  if (ONLINE_MODE) return status?.status === 'verified' ? 'Tersimpan di server' : 'Tersimpan'
  if (!status) return 'Memeriksa salinan…'
  if (status.status === 'verified') return 'Foto aman di HP'
  if (status.status === 'local-only') return 'Tersimpan di perangkat (PWA)'
  return 'Belum tersalin ke Galeri'
}

function PhotoTile({
  photo,
  side,
  busy,
  count,
  backup,
  retrying,
  onCapture,
  onRetry,
  onZoom,
}: {
  photo?: LocalPhoto
  side: PhotoSide
  busy: boolean
  count: number
  backup?: PhotoBackupStatus
  retrying: boolean
  onCapture: () => void
  onRetry?: () => void
  onZoom?: () => void
}) {
  const url = useObjectUrl(photo?.blob)
  const label = sideLabel(side)
  const needsBackup = Boolean(photo) && (backup?.status === 'incomplete' || !backup)

  return (
    <div
      className={`field-photo-tile${photo ? ' has-photo' : ''}${
        photo && backup?.status === 'incomplete' ? ' is-backup-warning' : ''
      }`}
    >
      <div className="field-photo-tile__preview">
        {url && photo && onZoom ? (
          <button
            type="button"
            className="field-photo-tile__zoom"
            onClick={onZoom}
            aria-label={`Perbesar foto ${label.toLowerCase()}`}
          >
            <img src={url} alt={`Foto ${label.toLowerCase()}`} loading="lazy" />
            <span className="field-photo-tile__zoom-icon" aria-hidden="true">
              <ZoomIn size={13} />
            </span>
          </button>
        ) : url ? (
          <img src={url} alt={`Foto ${label.toLowerCase()}`} loading="lazy" />
        ) : (
          <span className="field-photo-tile__placeholder">
            <ImageIcon size={20} />
            {label}
          </span>
        )}
        {count > 1 && <span className="field-photo-tile__count">{count} foto</span>}
      </div>
      <div className="field-photo-tile__body">
        <strong>{label}</strong>
        <span className={backup?.status === 'incomplete' ? 'is-danger' : undefined}>
          {photo
            ? `${formatPhotoSize(photo.size ?? photo.blob?.size ?? 0)} · ${backupStatusLabel(
                backup
              )}`
            : 'Belum ada foto'}
        </span>
        {photo && backup?.status === 'incomplete' && backup.reason && (
          <span className="field-photo-tile__backup-reason">{backup.reason}</span>
        )}
      </div>
      <div className="field-photo-tile__actions">
        <button type="button" className="field-photo-action" onClick={onCapture} disabled={busy}>
          <Camera size={14} />
          {photo ? 'Tambah' : 'Ambil'}
        </button>
        {photo && backup?.status === 'incomplete' && onRetry && (
          <button
            type="button"
            className="field-photo-action field-photo-action--warning"
            onClick={onRetry}
            disabled={busy || retrying || !needsBackup}
            title="Salin ulang dan verifikasi foto di Galeri"
          >
            <RefreshCw size={14} className={retrying ? 'is-spinning' : undefined} />
            {retrying ? 'Menyalin' : 'Salin'}
          </button>
        )}
      </div>
      {busy && <span className="field-photo-tile__busy">Memproses...</span>}
    </div>
  )
}

function PhotoLightbox({
  url,
  label,
  onClose,
  onDelete,
}: {
  url: string
  label: string
  onClose: () => void
  onDelete: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, onClose)

  return createPortal(
    <div
      className="image-zoom-backdrop photo-zoom-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="image-zoom-dialog photo-zoom-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Foto ${label}`}
        tabIndex={-1}
      >
        <button
          type="button"
          className="image-zoom-close"
          onClick={onClose}
          aria-label="Tutup foto"
        >
          <X size={18} />
        </button>
        <img className="image-zoom-img photo-zoom-img" src={url} alt={`Foto ${label}`} />
        <div className="photo-zoom-actions">
          <span className="image-zoom-caption">{label}</span>
          <button type="button" className="field-button photo-zoom-delete" onClick={onDelete}>
            <Trash2 size={14} /> Hapus foto
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default function PhotoGrid({
  itemId,
  visitId,
  ownerId,
  scope = 'product',
  title,
  description,
  hint,
  onPhotosChanged,
  onPersisted,
  setError,
  setNotice,
}: {
  itemId: string
  visitId: string
  ownerId: string
  scope?: PhotoScope
  title?: string
  description?: string
  hint?: string
  onPhotosChanged?: (count: number) => void
  onPersisted?: () => void | Promise<void>
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const heading = title ?? (scope === 'variant' ? 'Foto Varian' : 'Foto Produk')
  const formatDescription =
    description ?? (scope === 'variant' ? 'Opsional · foto varian' : 'Opsional · 7 format')
  const [photos, setPhotos] = useState<LocalPhoto[]>([])
  const [zoomPhoto, setZoomPhoto] = useState<{ photo: LocalPhoto; label: string } | null>(null)
  const zoomPhotoUrl = useObjectUrl(zoomPhoto?.photo.blob)
  const [showExtraSides, setShowExtraSides] = useState(false)
  const [busySide, setBusySide] = useState<UploadSide | null>(null)
  const [cameraSide, setCameraSide] = useState<UploadSide | null>(null)
  const [retryingPhotoId, setRetryingPhotoId] = useState<string | null>(null)
  const [backupStatuses, setBackupStatuses] = useState<Record<string, PhotoBackupStatus>>({})
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const mountedRef = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingSide = useRef<UploadSide>('front')
  const extraPhotoGridId = useId()

  useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refreshBackupStatuses = useCallback(async (rows: LocalPhoto[]) => {
    if (ONLINE_MODE || rows.length === 0) {
      setBackupStatuses({})
      return
    }
    const statuses = await verifyPhotoCopies(
      rows.map((row) => row.id),
      Math.min(4, rows.length)
    )
    setBackupStatuses(Object.fromEntries(statuses.map((status) => [status.photoId, status])))
  }, [])

  const listScopedPhotos = useCallback(async () => {
    const rows = await listPhotos(itemId)
    return rows.filter((row) => photoMatchesScope(row, scope))
  }, [itemId, scope])

  const refresh = useCallback(
    async (knownStatus?: PhotoBackupStatus, removedPhotoId?: string, pendingPhotoId?: string) => {
      const rows = await listScopedPhotos()
      setPhotos(rows)
      onPhotosChanged?.(rows.length)
      if (knownStatus) {
        setBackupStatuses((current) => ({ ...current, [knownStatus.photoId]: knownStatus }))
      } else if (removedPhotoId) {
        setBackupStatuses((current) => {
          const next = { ...current }
          delete next[removedPhotoId]
          return next
        })
      } else if (pendingPhotoId) {
        setBackupStatuses((current) => {
          const next = { ...current }
          delete next[pendingPhotoId]
          return next
        })
      } else {
        void refreshBackupStatuses(rows).catch(() => undefined)
      }
      return false
    },
    [listScopedPhotos, onPhotosChanged, refreshBackupStatuses]
  )

  async function finishBackgroundBackup(photoId: string, label: string) {
    let status: PhotoBackupStatus
    try {
      status = await ensurePhotoCopy(photoId, { fresh: true })
    } catch (caught) {
      status = {
        photoId,
        status: 'incomplete',
        dbOk: true,
        externalOk: false,
        needsBackup: true,
        platform: 'android',
        reason:
          caught instanceof Error && caught.message
            ? caught.message
            : 'Salinan Galeri gagal dibuat.',
      }
    }
    if (!mountedRef.current) return
    setBackupStatuses((current) => ({ ...current, [photoId]: status }))
    if (status.status === 'verified') {
      setNotice(`${label} tersimpan dan salinan Galeri terverifikasi.`)
    } else {
      setNotice(`${label} tersimpan di perangkat.`)
      setError(
        `Salinan Galeri belum lengkap: ${status.reason ?? 'salinan Galeri gagal dibuat.'} Tekan Salin untuk mencoba lagi.`
      )
    }
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      listScopedPhotos()
        .then((rows) => {
          setPhotos(rows)
          return refreshBackupStatuses(rows)
        })
        .catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [listScopedPhotos, refreshBackupStatuses])

  useEffect(() => {
    let active = true
    listScopedPhotos()
      .then((rows) => {
        if (!active) return
        setPhotos(rows)
        onPhotosChanged?.(rows.length)
        void refreshBackupStatuses(rows).catch(() => undefined)
      })
      .catch(() => setError('Foto lokal tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [listScopedPhotos, onPhotosChanged, refreshBackupStatuses, setError])

  const sidePhotos = useMemo(
    () => photos.filter((photo) => photo.side !== DOCUMENTATION_SIDE),
    [photos]
  )
  const extraSidePhotosCount = useMemo(
    () =>
      sidePhotos.filter((photo) => EXTRA_PHOTO_SIDES.some((side) => side.id === photo.side)).length,
    [sidePhotos]
  )
  const backupSummary = useMemo(
    () => summarizePhotoCopyStatuses(Object.values(backupStatuses)),
    [backupStatuses]
  )
  const backupsLoading = photos.length > 0 && photos.some((photo) => !backupStatuses[photo.id])

  useEffect(() => {
    onPhotosChanged?.(photos.length)
  }, [onPhotosChanged, photos.length])

  function latestForSide(side: string) {
    return sidePhotos
      .filter((photo) => photo.side === side)
      .sort((left, right) => right.updatedAt - left.updatedAt)[0]
  }

  const renderPhotoTile = (side: PhotoSideEntry) => {
    const photo = latestForSide(side.id)
    const count = sidePhotos.filter((row) => row.side === side.id).length
    return (
      <PhotoTile
        key={side.id}
        side={side.id}
        photo={photo}
        count={count}
        backup={photo ? backupStatuses[photo.id] : undefined}
        retrying={photo ? retryingPhotoId === photo.id : false}
        busy={busySide === side.id}
        onCapture={() => startCapture(side.id)}
        onRetry={() => {
          if (photo) void retryBackup(photo)
        }}
        onZoom={
          photo ? () => setZoomPhoto({ photo, label: `${heading} · ${side.label}` }) : undefined
        }
      />
    )
  }

  function pick(side: UploadSide) {
    pendingSide.current = side
    inputRef.current?.click()
  }

  function startCapture(side: UploadSide) {
    if (!navigator.mediaDevices?.getUserMedia) {
      pick(side)
      return
    }
    setCameraSide(side)
  }

  async function saveCompressedPhoto(
    side: UploadSide,
    compressed: { blob: Blob; width: number; height: number; size: number },
    clearInput: boolean
  ) {
    setBusySide(side)
    setError(null)
    try {
      const digest = await sha256Hex(compressed.blob)
      const photo: LocalPhoto = {
        id: crypto.randomUUID(),
        ownerId,
        itemId,
        side,
        photoScope: scope,
        targetKind: 'item',
        targetName: null,
        path: '',
        sha256: digest,
        blob: compressed.blob,
        width: compressed.width,
        height: compressed.height,
        size: compressed.size,
        capturedAt: new Date().toISOString(),
        version: 1,
        dirty: true,
        syncState: 'pending',
        updatedAt: Date.now(),
      }

      // Blob lokal selalu ditulis lebih dulu agar kegagalan salinan eksternal
      // tidak menghilangkan foto dari draft.
      await Promise.all([savePhoto(photo), touchVisit(visitId)])

      if (ONLINE_MODE) {
        const label = `Foto ${sideLabel(side).toLowerCase()}`
        setNotice(`${label} tersimpan dan dikirim ke server.`)
        await refresh(undefined, undefined, photo.id)
        void onPersisted?.()
        return
      }

      const nativeBackup = isNativePhotoBackupAvailable()
      if (nativeBackup) {
        const label = `Foto ${sideLabel(side).toLowerCase()}`
        // Simpan lokal dulu dan tampilkan foto segera; penyalinan ke Galeri
        // diverifikasi di latar belakang agar pengambilan foto tidak menunggu.
        setNotice(`${label} tersimpan. Menyalin ke Galeri…`)
        await refresh(undefined, undefined, photo.id)
        void onPersisted?.()
        void finishBackgroundBackup(photo.id, label)
        return
      }

      await attemptWebDownloadCopy(photo).catch(() => undefined)
      const status = await ensurePhotoCopy(photo.id)
      setNotice(
        `Foto ${sideLabel(side).toLowerCase()} tersimpan di perangkat. Di PWA, file unduhan ada di folder Download dan tidak dapat diverifikasi otomatis.`
      )

      await refresh(status)
      void onPersisted?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Foto gagal disimpan.')
    } finally {
      setBusySide(null)
      if (clearInput && inputRef.current) inputRef.current.value = ''
    }
  }

  async function handleFile(file: File | undefined, explicitSide?: UploadSide) {
    if (!file) return
    const side = explicitSide ?? pendingSide.current
    setBusySide(side)
    setError(null)
    try {
      if (file.size > 25 * 1024 * 1024) {
        throw new Error('Foto terlalu besar. Maksimal file asli 25 MB.')
      }
      const compressed = await compressImage(file)
      await saveCompressedPhoto(side, compressed, true)
    } catch (caught) {
      setBusySide(null)
      setError(caught instanceof Error ? caught.message : 'Foto gagal disimpan.')
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function handleCaptured(side: UploadSide, image: CapturedImage) {
    await saveCompressedPhoto(side, image, false)
  }

  async function retryBackup(photo: LocalPhoto) {
    setRetryingPhotoId(photo.id)
    setError(null)
    try {
      const status = await ensurePhotoCopy(photo.id)
      setBackupStatuses((current) => ({ ...current, [photo.id]: status }))
      if (status.status === 'verified') {
        setNotice('Salinan Galeri terverifikasi.')
      } else {
        setError(`Salinan Galeri belum lengkap: ${status.reason ?? 'salinan Galeri gagal dibuat.'}`)
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Salinan Galeri belum lengkap.')
    } finally {
      setRetryingPhotoId(null)
    }
  }

  function remove(photo: LocalPhoto) {
    confirm({
      title: `Hapus foto ${sideLabel(photo.side).toLowerCase()}?`,
      description: ONLINE_MODE
        ? 'Foto akan dihapus dari perangkat ini.'
        : 'Foto akan dihapus dari perangkat. Salinan foto di Galeri tetap disimpan sebagai arsip.',
      confirmLabel: 'Hapus foto',
      danger: true,
      onConfirm: async () => {
        setBusySide(photo.side as UploadSide)
        try {
          await deletePhoto(photo.id)
          await touchVisit(visitId)
          await refresh(undefined, photo.id)
          setNotice(
            ONLINE_MODE
              ? 'Foto dihapus dari perangkat ini.'
              : 'Foto dihapus dari perangkat. Salinan di Galeri tidak dihapus otomatis.'
          )
        } catch {
          setError('Foto gagal dihapus.')
        } finally {
          setBusySide(null)
        }
      },
    })
  }

  return (
    <div className="field-photo-grid-wrap" data-photo-scope={scope}>
      <div className="field-photo-grid-head">
        <div>
          <h3>{heading}</h3>
          <p>{formatDescription}</p>
        </div>
        <span className="field-count">{sidePhotos.length} foto</span>
      </div>

      {!ONLINE_MODE && photos.length > 0 && (
        <div
          className={`field-photo-backup-summary${
            backupSummary.needsBackup > 0 ? ' is-warning' : ''
          }`}
          role="status"
        >
          <span>
            {backupsLoading
              ? 'Memeriksa salinan foto…'
              : isNativePhotoBackupAvailable()
                ? `${backupSummary.verified} foto aman di HP / ${backupSummary.needsBackup} belum tersalin`
                : `${backupSummary.localOnly} foto tersimpan di perangkat (PWA)`}
          </span>
          {isNativePhotoBackupAvailable() && backupSummary.needsBackup > 0 && (
            <span className="field-photo-backup-summary__hint">
              Salinan Galeri belum lengkap. Ketuk Salin pada foto yang bermasalah.
            </span>
          )}
        </div>
      )}

      <div className="field-photo-requirement-head is-ready" role="status">
        <span className="field-required-badge">Opsional</span>
        <span>{scope === 'variant' ? 'Foto varian opsional.' : 'Foto produk opsional.'}</span>
      </div>

      <input
        ref={inputRef}
        className="field-hidden-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => handleFile(event.target.files?.[0])}
      />

      <div className="field-photo-grid">{PRIMARY_PHOTO_SIDES.map(renderPhotoTile)}</div>

      <button
        type="button"
        className="field-photo-toggle"
        aria-expanded={showExtraSides}
        aria-controls={extraPhotoGridId}
        aria-label={
          showExtraSides
            ? 'Sembunyikan foto lainnya'
            : extraSidePhotosCount > 0
              ? `Tampilkan 3 foto lainnya (${extraSidePhotosCount} foto terisi)`
              : 'Tampilkan 3 foto lainnya'
        }
        onClick={() => setShowExtraSides((value) => !value)}
      >
        {showExtraSides ? (
          <ChevronUp size={18} aria-hidden="true" />
        ) : (
          <ChevronDown size={18} aria-hidden="true" />
        )}
        <span>{showExtraSides ? 'Sembunyikan foto lainnya' : 'Tampilkan 3 foto lainnya'}</span>
        {!showExtraSides && extraSidePhotosCount > 0 && (
          <span className="field-photo-toggle__meta">· {extraSidePhotosCount} foto</span>
        )}
      </button>

      {showExtraSides && (
        <div id={extraPhotoGridId} className="field-photo-grid field-photo-grid--extra">
          {EXTRA_PHOTO_SIDES.map(renderPhotoTile)}
        </div>
      )}

      {sidePhotos.length > 0 && (
        <details className="field-photo-history">
          <summary>Daftar semua foto ({sidePhotos.length})</summary>
          <ul>
            {[...sidePhotos]
              .sort((left, right) => right.updatedAt - left.updatedAt)
              .map((photo) => {
                const backup = backupStatuses[photo.id]
                return (
                  <li key={photo.id}>
                    <span>
                      {sideLabel(photo.side)} ·{' '}
                      {formatPhotoSize(photo.size ?? photo.blob?.size ?? 0)} ·{' '}
                      {backupStatusLabel(backup)}
                    </span>
                    <span className="field-photo-history__actions">
                      {backup?.status === 'incomplete' && (
                        <button
                          type="button"
                          className="field-link-button"
                          onClick={() => void retryBackup(photo)}
                          disabled={retryingPhotoId === photo.id}
                        >
                          <RefreshCw size={14} /> Salin
                        </button>
                      )}
                      <button
                        type="button"
                        className="field-link-button"
                        onClick={() => void remove(photo)}
                        aria-label={`Hapus foto ${sideLabel(photo.side)}`}
                      >
                        <Trash2 size={14} /> Hapus
                      </button>
                    </span>
                  </li>
                )
              })}
          </ul>
        </details>
      )}

      <p className="field-photo-hint">
        {hint ?? (ONLINE_MODE ? 'Tersimpan di server.' : 'Tersimpan otomatis.')}
      </p>

      {cameraSide && (
        <CameraCapture
          sideLabel={sideLabel(cameraSide)}
          onCapture={(image) => {
            const side = cameraSide
            setCameraSide(null)
            if (side) void handleCaptured(side, image)
          }}
          onFallback={() => {
            const side = cameraSide
            setCameraSide(null)
            pick(side)
          }}
          onClose={() => setCameraSide(null)}
        />
      )}
      {confirmDialog}
      {zoomPhoto && zoomPhotoUrl && (
        <PhotoLightbox
          url={zoomPhotoUrl}
          label={zoomPhoto.label}
          onClose={() => setZoomPhoto(null)}
          onDelete={() => {
            const photo = zoomPhoto.photo
            setZoomPhoto(null)
            void remove(photo)
          }}
        />
      )}
    </div>
  )
}
