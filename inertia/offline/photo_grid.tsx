import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, Trash2 } from 'lucide-react'
import { shapeLabels, type ShapeKind } from '@shared/measure/shapes'
import {
  orderedPhotoSides,
  photoRequirementGroups,
  photoRequirementSatisfied,
  photoSideRequirement,
  targetKey,
  targetLabel,
  type MeasureTargetKind,
  type PhotoSideRequirement,
} from '@shared/measure/workflow'
import {
  PHOTO_SIDES,
  compressImage,
  formatPhotoSize,
  sha256Hex,
  sideLabel,
  type PhotoSide,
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
import { saveRecentCaptureToGallery } from '../lib/device_gallery'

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

function PhotoTile({
  photo,
  side,
  busy,
  count,
  requirement,
  onCapture,
  onDelete,
}: {
  photo?: LocalPhoto
  side: PhotoSide
  busy: boolean
  count: number
  requirement: PhotoSideRequirement
  onCapture: () => void
  onDelete: () => void
}) {
  const url = useObjectUrl(photo?.blob)
  const label = sideLabel(side)

  return (
    <div
      className={`field-photo-tile${photo ? ' has-photo' : ''}${
        requirement === 'required' ? ' is-required' : ''
      }`}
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
        <span>
          {photo
            ? `${formatPhotoSize(photo.size ?? photo.blob?.size ?? 0)} · tersimpan`
            : 'Belum ada foto'}
        </span>
      </div>
      <div className="field-photo-tile__actions">
        <button type="button" className="field-photo-action" onClick={onCapture} disabled={busy}>
          <Camera size={14} />
          {photo ? 'Tambah' : 'Ambil'}
        </button>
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

export default function PhotoGrid({
  itemId,
  visitId,
  ownerId,
  onPhotosChanged,
  setError,
  setNotice,
}: {
  itemId: string
  visitId: string
  ownerId: string
  onPhotosChanged?: (count: number) => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [photos, setPhotos] = useState<LocalPhoto[]>([])
  const [target, setTarget] = useState<MeasureTargetKind>('item')
  const [partName, setPartName] = useState('')
  const [shape, setShape] = useState<ShapeKind>('box')
  const [busySide, setBusySide] = useState<PhotoSide | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingSide = useRef<PhotoSide>('top')
  const currentKey = targetKey(target, target === 'part' ? partName : null)
  const activeLabel = targetLabel(target, target === 'part' ? partName : null)

  async function refresh() {
    const rows = await listPhotos(itemId)
    setPhotos(rows)
    onPhotosChanged?.(rows.length)
  }

  useEffect(() => {
    let active = true
    Promise.all([listPhotos(itemId), getMeta<ShapeKind>(`measureShape:${itemId}`)])
      .then(([rows, savedShape]) => {
        if (!active) return
        setPhotos(rows)
        if (savedShape && SHAPES.includes(savedShape)) setShape(savedShape)
        onPhotosChanged?.(rows.length)
      })
      .catch(() => setError('Foto lokal tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [itemId, onPhotosChanged, setError])

  const targetPhotos = useMemo(
    () => photos.filter((photo) => photoTarget(photo).key === currentKey),
    [photos, currentKey]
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

  function changeShape(next: ShapeKind) {
    setShape(next)
    setMeta(`measureShape:${itemId}`, next).catch(() => undefined)
  }

  function latestForSide(side: string) {
    return targetPhotos
      .filter((photo) => photo.side === side)
      .sort((left, right) => right.updatedAt - left.updatedAt)[0]
  }

  function pick(side: PhotoSide) {
    pendingSide.current = side
    inputRef.current?.click()
  }

  async function handleFile(file: File | undefined) {
    if (!file) return
    const side = pendingSide.current
    setBusySide(side)
    setError(null)

    try {
      if (file.size > 25 * 1024 * 1024) {
        throw new Error('Foto terlalu besar. Maksimal file asli 25 MB.')
      }
      saveRecentCaptureToGallery(file, 'foto-lapangan')
      const compressed = await compressImage(file)
      const digest = await sha256Hex(compressed.blob)
      const photo: LocalPhoto = {
        id: crypto.randomUUID(),
        ownerId,
        itemId,
        side,
        targetKind: target,
        targetName: target === 'part' ? partName.trim() || null : null,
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

      await savePhoto(photo)
      await touchVisit(visitId)
      await refresh()
      setNotice(`Foto ${sideLabel(side).toLowerCase()} (${activeLabel}) tersimpan di perangkat.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Foto gagal disimpan.')
    } finally {
      setBusySide(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function remove(photo: LocalPhoto) {
    const targetInfo = photoTarget(photo)
    const label = targetLabel(targetInfo.kind, targetInfo.name)
    if (
      !window.confirm(
        `Hapus foto ${sideLabel(photo.side).toLowerCase()} untuk ${label}? Hasil ukur yang memakai foto ini ditandai perlu diukur ulang.`
      )
    ) {
      return
    }
    setBusySide(photo.side as PhotoSide)
    try {
      await deletePhoto(photo.id)
      await touchVisit(visitId)
      await refresh()
      setNotice('Foto dihapus dari perangkat.')
    } catch {
      setError('Foto gagal dihapus.')
    } finally {
      setBusySide(null)
    }
  }

  return (
    <div className="field-photo-grid-wrap">
      <div className="field-photo-grid-head">
        <div>
          <h3>Foto barang</h3>
          <p>
            Pilih yang difoto: barang, kemasan, atau bagian set. Satu sisi bisa punya beberapa foto.
          </p>
        </div>
        <span className="field-count">{photos.length} foto</span>
      </div>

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

      <div
        className={`field-photo-requirement-head${requirementReady ? ' is-ready' : ''}`}
        role="status"
      >
        <span className="field-required-badge">
          {requirementReady ? 'Foto wajib lengkap' : 'Wajib diisi'}
        </span>
        <span>
          Patokan {shapeLabels[shape].toLowerCase()}: <strong>{patokanText}</strong>. Sisi lain
          boleh dipakai sebagai pengganti.
        </span>
      </div>

      <input
        ref={inputRef}
        className="field-hidden-input"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => handleFile(event.target.files?.[0])}
      />

      <div className="field-photo-grid">
        {orderedSides.map((side) => {
          const photo = latestForSide(side.id)
          const count = targetPhotos.filter((row) => row.side === side.id).length
          return (
            <PhotoTile
              key={side.id}
              side={side.id}
              photo={photo}
              count={count}
              requirement={photoSideRequirement(shape, targetSides, side.id)}
              busy={busySide === side.id}
              onCapture={() => pick(side.id)}
              onDelete={() => {
                if (photo) void remove(photo)
              }}
            />
          )
        })}
      </div>

      {targetPhotos.length > 0 && (
        <details className="field-photo-history">
          <summary>
            Daftar foto {activeLabel} ({targetPhotos.length})
          </summary>
          <ul>
            {[...targetPhotos]
              .sort((left, right) => right.updatedAt - left.updatedAt)
              .map((photo) => (
                <li key={photo.id}>
                  <span>
                    {sideLabel(photo.side)} · {formatPhotoSize(photo.size ?? photo.blob?.size ?? 0)}
                  </span>
                  <button
                    type="button"
                    className="field-link-button"
                    onClick={() => void remove(photo)}
                    aria-label={`Hapus foto ${sideLabel(photo.side)}`}
                  >
                    <Trash2 size={14} /> Hapus
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}

      <p className="field-photo-hint">
        Tanda <strong>Wajib</strong> mengikuti bentuk dan target aktif; foto bertanda{' '}
        <strong>Opsional</strong> adalah alternatif. Foto dikompres di perangkat (maksimal 1600 px),
        disimpan lokal, dan di Android foto kamera baru disalin ke galeri HP.
      </p>
    </div>
  )
}
