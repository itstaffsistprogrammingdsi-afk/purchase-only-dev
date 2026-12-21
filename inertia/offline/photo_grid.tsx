import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, RefreshCw, Trash2 } from 'lucide-react'
import { shapeLabels, type ShapeKind } from '@shared/measure/shapes'
import {
  orderedPhotoSides,
  photoRequirementGroups,
  photoRequirementSatisfied,
  photoSideRequirement,
  targetKey,
  targetLabel,
  type MeasureMethod,
  type MeasureTargetKind,
  type PhotoSideRequirement,
} from '@shared/measure/workflow'
import {
  DOCUMENTATION_SIDE,
  PHOTO_SIDES,
  compressImage,
  formatPhotoSize,
  sha256Hex,
  sideLabel,
  type PhotoSide,
  type UploadSide,
} from './photos'
import {
  deletePhoto,
  getMeta,
  listPhotos,
  savePhoto,
  setMeta,
  touchVisit,
  type LocalPhoto,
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

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']
const requirementLabels: Record<PhotoSideRequirement, string> = {
  required: 'Wajib',
  satisfied: 'Wajib ✓',
  optional: '',
}

const TARGET_OPTIONS: { id: MeasureTargetKind; label: string }[] = [
  { id: 'item', label: 'Barang' },
  { id: 'package', label: 'Kemasan' },
  { id: 'part', label: 'Bagian set' },
]

function photoTarget(photo: LocalPhoto) {
  const kind: MeasureTargetKind =
    photo.targetKind === 'package' || photo.targetKind === 'part' ? photo.targetKind : 'item'
  const name = kind === 'part' ? (photo.targetName ?? '').trim() || null : null
  return { kind, name, key: targetKey(kind, name) }
}

function useObjectUrl(blob?: Blob) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : ''), [blob])

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  return url
}

export function backupStatusLabel(status?: PhotoBackupStatus) {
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
  requirement,
  backup,
  retrying,
  onCapture,
  onRetry,
  onDelete,
}: {
  photo?: LocalPhoto
  side: PhotoSide
  busy: boolean
  count: number
  requirement: PhotoSideRequirement
  backup?: PhotoBackupStatus
  retrying: boolean
  onCapture: () => void
  onRetry?: () => void
  onDelete: () => void
}) {
  const url = useObjectUrl(photo?.blob)
  const label = sideLabel(side)
  const needsBackup = Boolean(photo) && (backup?.status === 'incomplete' || !backup)

  return (
    <div
      className={`field-photo-tile${photo ? ' has-photo' : ''}${
        requirement === 'required' ? ' is-required' : ''
      }${photo && backup?.status === 'incomplete' ? ' is-backup-warning' : ''}`}
    >
      <div className="field-photo-tile__preview">
        {url ? (
          <img src={url} alt={`Foto ${label.toLowerCase()}`} loading="lazy" />
        ) : (
          <span className="field-photo-tile__placeholder">
            <ImageIcon size={20} />
            {label}
          </span>
        )}
        {requirement !== 'optional' && (
          <span className={`field-photo-required is-${requirement}`}>
            {requirementLabels[requirement]}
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
        {photo && (
          <button
            type="button"
            className="field-photo-action field-photo-action--danger"
            onClick={onDelete}
            disabled={busy}
            aria-label={`Hapus foto ${label}`}
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {busy && <span className="field-photo-tile__busy">Memproses...</span>}
    </div>
  )
}

function DocumentationPhotoTile({
  photo,
  backup,
  busy,
  retrying,
  onRetry,
  onDelete,
}: {
  photo: LocalPhoto
  backup?: PhotoBackupStatus
  busy: boolean
  retrying: boolean
  onRetry: () => void
  onDelete: () => void
}) {
  const url = useObjectUrl(photo.blob)
  const needsBackup = backup?.status === 'incomplete' || !backup

  return (
    <div
      className={`field-photo-doc${backup?.status === 'incomplete' ? ' is-backup-warning' : ''}`}
    >
      <div className="field-photo-tile__preview">
        {url ? (
          <img src={url} alt="Foto dokumentasi barang" loading="lazy" />
        ) : (
          <span className="field-photo-tile__placeholder">
            <ImageIcon size={20} />
            Dokumentasi
          </span>
        )}
      </div>
      <div className="field-photo-tile__body">
        <strong>Dokumentasi</strong>
        <span className={backup?.status === 'incomplete' ? 'is-danger' : undefined}>
          {`${formatPhotoSize(photo.size ?? photo.blob?.size ?? 0)} • ${backupStatusLabel(backup)}`}
        </span>
        {backup?.status === 'incomplete' && backup.reason && (
          <span className="field-photo-tile__backup-reason">{backup.reason}</span>
        )}
      </div>
      <div className="field-photo-tile__actions">
        {backup?.status === 'incomplete' && (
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
        <button
          type="button"
          className="field-photo-action field-photo-action--danger"
          onClick={onDelete}
          disabled={busy}
          aria-label="Hapus foto dokumentasi"
        >
          <Trash2 size={14} />
        </button>
      </div>
      {busy && <span className="field-photo-tile__busy">Memproses...</span>}
    </div>
  )
}

export default function PhotoGrid({
  itemId,
  visitId,
  ownerId,
  measureMethod = 'photo',
  initialShape,
  onPhotosChanged,
  onPhotoCaptured,
  setError,
  setNotice,
}: {
  itemId: string
  visitId: string
  ownerId: string
  measureMethod?: MeasureMethod
  initialShape?: ShapeKind
  onPhotosChanged?: (count: number, ready?: boolean, shape?: ShapeKind) => void
  onPhotoCaptured?: (readyForMeasure: boolean) => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const resolvedInitialShape: ShapeKind =
    initialShape && SHAPES.includes(initialShape) ? initialShape : 'box'
  const initialShapeRef = useRef<ShapeKind>(resolvedInitialShape)
  const [photos, setPhotos] = useState<LocalPhoto[]>([])
  const [target, setTarget] = useState<MeasureTargetKind>('item')
  const [partName, setPartName] = useState('')
  const [shape, setShape] = useState<ShapeKind>(() => resolvedInitialShape)
  const [busySide, setBusySide] = useState<UploadSide | null>(null)
  const [cameraSide, setCameraSide] = useState<UploadSide | null>(null)
  const [retryingPhotoId, setRetryingPhotoId] = useState<string | null>(null)
  const [backupStatuses, setBackupStatuses] = useState<Record<string, PhotoBackupStatus>>({})
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const mountedRef = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingSide = useRef<UploadSide>('top')
  const currentKey = targetKey(target, target === 'part' ? partName : null)
  const activeLabel = targetLabel(target, target === 'part' ? partName : null)

  useEffect(() => {
    return () => {
      mountedRef.current = false
    }
  }, [])

  const refreshBackupStatuses = useCallback(async (rows: LocalPhoto[]) => {
    if (rows.length === 0) {
      setBackupStatuses({})
      return
    }
    const statuses = await verifyPhotoCopies(
      rows.map((row) => row.id),
      Math.min(4, rows.length)
    )
    setBackupStatuses(Object.fromEntries(statuses.map((status) => [status.photoId, status])))
  }, [])

  const refresh = useCallback(
    async (knownStatus?: PhotoBackupStatus, removedPhotoId?: string, pendingPhotoId?: string) => {
      const rows = await listPhotos(itemId)
      const ready = photoRequirementSatisfied(
        shape,
        rows
          .filter(
            (photo) => photo.side !== DOCUMENTATION_SIDE && photoTarget(photo).key === currentKey
          )
          .map((photo) => photo.side)
      )
      setPhotos(rows)
      onPhotosChanged?.(rows.length, ready, shape)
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
      return ready
    },
    [currentKey, itemId, onPhotosChanged, refreshBackupStatuses, shape]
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
      listPhotos(itemId)
        .then((rows) => {
          setPhotos(rows)
          return refreshBackupStatuses(rows)
        })
        .catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [itemId, refreshBackupStatuses])

  useEffect(() => {
    let active = true
    Promise.all([listPhotos(itemId), getMeta<ShapeKind>(`measureShape:${itemId}`)])
      .then(([rows, savedShape]) => {
        if (!active) return
        const effectiveShape =
          savedShape && SHAPES.includes(savedShape) ? savedShape : initialShapeRef.current
        setPhotos(rows)
        if (savedShape && SHAPES.includes(savedShape)) setShape(savedShape)
        onPhotosChanged?.(
          rows.length,
          photoRequirementSatisfied(
            effectiveShape,
            rows
              .filter(
                (photo) => photo.side !== DOCUMENTATION_SIDE && photoTarget(photo).key === 'item'
              )
              .map((photo) => photo.side)
          ),
          effectiveShape
        )
        void refreshBackupStatuses(rows).catch(() => undefined)
      })
      .catch(() => setError('Foto lokal tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [itemId, onPhotosChanged, refreshBackupStatuses, setError])

  const targetPhotos = useMemo(
    () =>
      photos.filter(
        (photo) => photo.side !== DOCUMENTATION_SIDE && photoTarget(photo).key === currentKey
      ),
    [photos, currentKey]
  )
  const documentationPhotos = useMemo(
    () =>
      [...photos]
        .filter((photo) => photo.side === DOCUMENTATION_SIDE)
        .sort((left, right) => right.updatedAt - left.updatedAt),
    [photos]
  )
  const targetSides = useMemo(() => targetPhotos.map((photo) => photo.side), [targetPhotos])
  const requirementReady = useMemo(
    () => photoRequirementSatisfied(shape, targetSides),
    [shape, targetSides]
  )
  const patokanText = useMemo(
    () =>
      photoRequirementGroups(shape)
        .map((group) => sideLabel(group[0]))
        .join(' + '),
    [shape]
  )
  const orderedSides = useMemo(
    () =>
      orderedPhotoSides(shape)
        .map((side) => PHOTO_SIDES.find((entry) => entry.id === side))
        .filter((entry): entry is (typeof PHOTO_SIDES)[number] => Boolean(entry)),
    [shape]
  )
  const backupSummary = useMemo(
    () => summarizePhotoCopyStatuses(Object.values(backupStatuses)),
    [backupStatuses]
  )
  const backupsLoading = photos.length > 0 && photos.some((photo) => !backupStatuses[photo.id])

  useEffect(() => {
    onPhotosChanged?.(photos.length, requirementReady, shape)
  }, [onPhotosChanged, photos.length, requirementReady, shape])

  function changeShape(next: ShapeKind) {
    setShape(next)
    setMeta(`measureShape:${itemId}`, next).catch(() => undefined)
  }

  function latestForSide(side: string) {
    return targetPhotos
      .filter((photo) => photo.side === side)
      .sort((left, right) => right.updatedAt - left.updatedAt)[0]
  }

  const primarySideCount = Math.min(
    orderedSides.length,
    Math.max(2, photoRequirementGroups(shape).length)
  )
  const primarySides = orderedSides.slice(0, primarySideCount)
  const extraSides = orderedSides.slice(primarySideCount)
  const extraPhotoCount = extraSides.reduce(
    (total, side) => total + targetPhotos.filter((row) => row.side === side.id).length,
    0
  )
  const renderPhotoTile = (side: (typeof orderedSides)[number]) => {
    const photo = latestForSide(side.id)
    const count = targetPhotos.filter((row) => row.side === side.id).length
    return (
      <PhotoTile
        key={side.id}
        side={side.id}
        photo={photo}
        count={count}
        requirement={
          measureMethod === 'manual'
            ? 'optional'
            : photoSideRequirement(shape, targetSides, side.id)
        }
        backup={photo ? backupStatuses[photo.id] : undefined}
        retrying={photo ? retryingPhotoId === photo.id : false}
        busy={busySide === side.id}
        onCapture={() => startCapture(side.id)}
        onRetry={() => {
          if (photo) void retryBackup(photo)
        }}
        onDelete={() => {
          if (photo) void remove(photo)
        }}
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
    const isDocumentation = side === DOCUMENTATION_SIDE
    setBusySide(side)
    setError(null)
    try {
      const digest = await sha256Hex(compressed.blob)
      const photo: LocalPhoto = {
        id: crypto.randomUUID(),
        ownerId,
        itemId,
        side,
        targetKind: isDocumentation ? 'item' : target,
        targetName: isDocumentation ? null : target === 'part' ? partName.trim() || null : null,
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

      const nativeBackup = isNativePhotoBackupAvailable()
      if (nativeBackup) {
        const label = isDocumentation
          ? 'Foto dokumentasi'
          : `Foto ${sideLabel(side).toLowerCase()} (${activeLabel})`
        // Simpan lokal dulu dan tampilkan foto segera; penyalinan ke Galeri
        // diverifikasi di latar belakang agar pengambilan foto tidak menunggu.
        setNotice(`${label} tersimpan. Menyalin ke Galeri…`)
        const ready = await refresh(undefined, undefined, photo.id)
        onPhotoCaptured?.(!isDocumentation && ready)
        void finishBackgroundBackup(photo.id, label)
        return
      }

      await attemptWebDownloadCopy(photo).catch(() => undefined)
      const status = await ensurePhotoCopy(photo.id)
      setNotice(
        isDocumentation
          ? 'Foto dokumentasi tersimpan di perangkat. Di PWA, file unduhan ada di folder Download dan tidak dapat diverifikasi otomatis.'
          : `Foto ${sideLabel(side).toLowerCase()} (${activeLabel}) tersimpan di perangkat. Di PWA, file unduhan ada di folder Download dan tidak dapat diverifikasi otomatis.`
      )

      const ready = await refresh(status)
      onPhotoCaptured?.(!isDocumentation && ready)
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
    const targetInfo = photoTarget(photo)
    const label = targetLabel(targetInfo.kind, targetInfo.name)
    confirm({
      title: `Hapus foto ${sideLabel(photo.side).toLowerCase()}?`,
      description: `Foto untuk ${label} akan dihapus dari perangkat. Hasil ukur yang memakai foto ini ditandai perlu diukur ulang. Salinan foto di Galeri tetap disimpan sebagai arsip.`,
      confirmLabel: 'Hapus foto',
      danger: true,
      onConfirm: async () => {
        setBusySide(photo.side as UploadSide)
        try {
          await deletePhoto(photo.id)
          await touchVisit(visitId)
          await refresh(undefined, photo.id)
          setNotice('Foto dihapus dari perangkat. Salinan di Galeri tidak dihapus otomatis.')
        } catch {
          setError('Foto gagal dihapus.')
        } finally {
          setBusySide(null)
        }
      },
    })
  }

  return (
    <div className="field-photo-grid-wrap">
      <div className="field-photo-grid-head">
        <div>
          <h3>Foto barang</h3>
          <p>
            {measureMethod === 'manual'
              ? 'Mode manual: foto ukur berkartu tidak wajib. Tambahkan foto dokumentasi bersih tanpa kartu di bawah.'
              : `Ambil foto ${patokanText.toLowerCase()} dengan kartu acuan terlihat. Sisi lain opsional.`}
          </p>
        </div>
        <span className="field-count">{photos.length} foto</span>
      </div>

      {photos.length > 0 && (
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

      <div className="field-photo-settings">
        <label className="field-label photo-shape-row" htmlFor={`photo-shape-${itemId}`}>
          Bentuk barang
          <select
            id={`photo-shape-${itemId}`}
            className="field-input"
            value={shape}
            onChange={(event) => changeShape(event.target.value as ShapeKind)}
          >
            {SHAPES.map((option) => (
              <option key={option} value={option}>
                {shapeLabels[option]}
              </option>
            ))}
          </select>
        </label>

        <details className="field-photo-more field-photo-target">
          <summary>Target ukur: {activeLabel} (ubah)</summary>
          <div className="field-choice-row photo-target-row" role="group" aria-label="Target foto">
            {TARGET_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`field-choice${target === option.id ? ' is-active' : ''}`}
                onClick={() => setTarget(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
          {target === 'part' && (
            <label className="field-label photo-part-name">
              Nama bagian
              <input
                className="field-input"
                value={partName}
                onChange={(event) => setPartName(event.target.value)}
                placeholder="Contoh: Tutup botol"
              />
            </label>
          )}
        </details>
      </div>

      <div
        className={`field-photo-requirement-head${
          requirementReady || measureMethod === 'manual' ? ' is-ready' : ''
        }`}
        role="status"
      >
        <span className="field-required-badge">
          {measureMethod === 'manual'
            ? requirementReady
              ? 'Foto ukur lengkap'
              : 'Foto ukur opsional'
            : requirementReady
              ? 'Foto lengkap'
              : `Perlu ${patokanText}`}
        </span>
        <span>
          {measureMethod === 'manual'
            ? 'Mode manual: syarat foto ukur berkartu tidak berlaku.'
            : requirementReady
              ? 'Semua foto wajib sudah ada.'
              : `Ambil foto ${patokanText.toLowerCase()} dengan kartu acuan terlihat.`}
        </span>
      </div>

      {measureMethod !== 'manual' && (
        <p className="field-photo-requirement-note">
          Kartu acuan boleh di sebelah barang, asal terlihat utuh dan sejajar/sebidang dengan sisi
          barang.
        </p>
      )}

      <input
        ref={inputRef}
        className="field-hidden-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => handleFile(event.target.files?.[0])}
      />

      <div className="field-photo-grid">{primarySides.map(renderPhotoTile)}</div>

      {extraSides.length > 0 && (
        <details className="field-photo-more">
          <summary>
            Sisi foto lain (opsional){extraPhotoCount > 0 ? ` · ${extraPhotoCount} foto` : ''}
          </summary>
          <div className="field-photo-grid">{extraSides.map(renderPhotoTile)}</div>
        </details>
      )}

      <section className="field-photo-docs" aria-label="Foto dokumentasi">
        <div className="field-photo-grid-head">
          <div>
            <h3>Foto dokumentasi (opsional)</h3>
            <p>
              Foto bersih tanpa kartu acuan untuk promosi, katalog, atau laporan. Tidak dihitung
              sebagai syarat foto ukur dan tetap ikut sinkron.
            </p>
          </div>
          <span className="field-count">{documentationPhotos.length} foto</span>
        </div>
        <div className="field-photo-docs__actions">
          <button
            type="button"
            className="field-button field-button--primary"
            onClick={() => startCapture(DOCUMENTATION_SIDE)}
            disabled={busySide === DOCUMENTATION_SIDE}
          >
            <Camera size={16} /> Ambil dokumentasi
          </button>
          <button
            type="button"
            className="field-button"
            onClick={() => pick(DOCUMENTATION_SIDE)}
            disabled={busySide === DOCUMENTATION_SIDE}
          >
            <ImageIcon size={16} /> Pilih file
          </button>
        </div>
        {documentationPhotos.length > 0 && (
          <div className="field-photo-docs__grid">
            {documentationPhotos.map((photo) => (
              <DocumentationPhotoTile
                key={photo.id}
                photo={photo}
                backup={backupStatuses[photo.id]}
                busy={busySide === DOCUMENTATION_SIDE}
                retrying={retryingPhotoId === photo.id}
                onRetry={() => void retryBackup(photo)}
                onDelete={() => void remove(photo)}
              />
            ))}
          </div>
        )}
      </section>

      {targetPhotos.length > 0 && (
        <details className="field-photo-history">
          <summary>
            Daftar foto {activeLabel} ({targetPhotos.length})
          </summary>
          <ul>
            {[...targetPhotos]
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
        Foto disimpan otomatis di HP. Di aplikasi Android, salinan juga disimpan ke Galeri.
      </p>

      {cameraSide && (
        <CameraCapture
          sideLabel={sideLabel(cameraSide)}
          mode={cameraSide === DOCUMENTATION_SIDE ? 'documentation' : 'measurement'}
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
    </div>
  )
}
