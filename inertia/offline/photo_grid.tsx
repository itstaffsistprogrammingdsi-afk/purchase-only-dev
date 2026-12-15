import { useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, Trash2 } from 'lucide-react'
import {
  PHOTO_SIDES,
  compressImage,
  formatPhotoSize,
  sha256Hex,
  sideLabel,
  type PhotoSide,
} from './photos'
import { deletePhoto, listPhotos, replacePhotoForSide, touchVisit, type LocalPhoto } from './store'
import { saveRecentCaptureToGallery } from '../lib/device_gallery'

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
  onCapture,
  onDelete,
}: {
  photo?: LocalPhoto
  side: PhotoSide
  busy: boolean
  onCapture: () => void
  onDelete: () => void
}) {
  const url = useObjectUrl(photo?.blob)
  const label = sideLabel(side)

  return (
    <div className={`field-photo-tile${photo ? ' has-photo' : ''}`}>
      <div className="field-photo-tile__preview">
        {url ? (
          <img src={url} alt={`Foto sisi ${label.toLowerCase()}`} loading="lazy" />
        ) : (
          <span className="field-photo-tile__placeholder">
            <ImageIcon size={20} />
            {label}
          </span>
        )}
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
          {photo ? 'Ganti' : 'Ambil'}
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
      {busy && <span className="field-photo-tile__busy">Memproses…</span>}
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
  const [busySide, setBusySide] = useState<PhotoSide | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const pendingSide = useRef<PhotoSide>('top')

  async function refresh() {
    const rows = await listPhotos(itemId)
    setPhotos(rows)
    onPhotosChanged?.(rows.length)
  }

  useEffect(() => {
    let active = true
    listPhotos(itemId)
      .then((rows) => {
        if (active) {
          setPhotos(rows)
          onPhotosChanged?.(rows.length)
        }
      })
      .catch(() => setError('Foto lokal tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [itemId, onPhotosChanged, setError])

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
      const current = photos.find((photo) => photo.side === side)
      const photo: LocalPhoto = {
        id: current?.id ?? crypto.randomUUID(),
        ownerId,
        itemId,
        side,
        path: current?.path ?? '',
        sha256: digest,
        blob: compressed.blob,
        width: compressed.width,
        height: compressed.height,
        size: compressed.size,
        capturedAt: new Date().toISOString(),
        version: (current?.version ?? 0) + 1,
        dirty: true,
        syncState: 'pending',
        updatedAt: Date.now(),
      }

      await replacePhotoForSide(photo)
      await touchVisit(visitId)
      await refresh()
      setNotice(`Foto ${sideLabel(side).toLowerCase()} tersimpan di perangkat.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Foto gagal disimpan.')
    } finally {
      setBusySide(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function remove(photo: LocalPhoto) {
    if (!window.confirm(`Hapus foto sisi ${sideLabel(photo.side).toLowerCase()}?`)) return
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
          <p>Ambil sisi yang relevan. Foto tidak wajib dan tidak memblokir simpan.</p>
        </div>
        <span className="field-count">{photos.length}/6</span>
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
        {PHOTO_SIDES.map((side) => (
          <PhotoTile
            key={side.id}
            side={side.id}
            photo={photos.find((photo) => photo.side === side.id)}
            busy={busySide === side.id}
            onCapture={() => pick(side.id)}
            onDelete={() => {
              const photo = photos.find((row) => row.side === side.id)
              if (photo) void remove(photo)
            }}
          />
        ))}
      </div>

      <p className="field-photo-hint">
        Foto dikompres di perangkat (maksimal 1600 px) dan disimpan lokal. Kamera atau galeri
        sama-sama didukung; jika izin kamera ditolak, pilih dari galeri. Di Android, foto yang baru
        diambil juga disalin ke galeri HP.
      </p>
    </div>
  )
}
