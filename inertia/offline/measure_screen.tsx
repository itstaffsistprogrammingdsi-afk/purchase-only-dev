import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import {
  computeHomography,
  distanceMm,
  referenceCorners,
  type Point,
} from '@shared/measure/geometry'
import { assessView } from '@shared/measure/quality'
import { shapeLabels, type ShapeKind, type ViewKind } from '@shared/measure/shapes'
import {
  listPhotos,
  saveMeasurement,
  type LocalItem,
  type LocalMeasurement,
  type LocalPhoto,
  type LocalVisit,
} from './store'

export type MeasureApplyPatch = {
  lengthMm?: number
  widthMm?: number
  heightMm?: number
  diameterMm?: number
}

type CardPreset = { id: string; name: string; widthMm: number; heightMm: number }

const CARD_PRESETS: CardPreset[] = [
  { id: 'ktp', name: 'KTP / kartu ATM', widthMm: 85.6, heightMm: 53.98 },
  { id: 'a4', name: 'Kertas A4', widthMm: 297, heightMm: 210 },
]

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']

const qualityLabels: Record<string, string> = {
  good: 'Baik',
  fair: 'Cukup',
  estimate: 'Estimasi',
  rejected: 'Ditolak',
}

function roundMm(value: number) {
  return Math.round(value)
}

export default function MeasureScreen({
  item,
  visit,
  onApply,
  onClose,
  setNotice,
}: {
  item: LocalItem
  visit: LocalVisit
  onApply: (patch: MeasureApplyPatch) => Promise<void>
  onClose: () => void
  setNotice: (message: string | null) => void
}) {
  const [photos, setPhotos] = useState<LocalPhoto[]>([])
  const [selectedPhotoId, setSelectedPhotoId] = useState('')
  const [shape, setShape] = useState<ShapeKind>('box')
  const [view, setView] = useState<ViewKind>('front')
  const [cardId, setCardId] = useState('ktp')
  const [customWidth, setCustomWidth] = useState('100')
  const [customHeight, setCustomHeight] = useState('60')
  const [points, setPoints] = useState<Point[]>([])
  const [dragging, setDragging] = useState<number | null>(null)
  const [zoom, setZoom] = useState(1)
  const [bitmapState, setBitmapState] = useState<{
    url: string
    image: HTMLImageElement
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const loupeRef = useRef<HTMLCanvasElement>(null)

  const selectedPhoto = photos.find((photo) => photo.id === selectedPhotoId) ?? null

  const photoUrl = useMemo(
    () => (selectedPhoto?.blob ? URL.createObjectURL(selectedPhoto.blob) : ''),
    [selectedPhoto]
  )

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl)
    }
  }, [photoUrl])

  const bitmap = bitmapState && bitmapState.url === photoUrl ? bitmapState.image : null

  useEffect(() => {
    let active = true
    listPhotos(item.id)
      .then((rows) => {
        if (!active) return
        setPhotos(rows)
        const first = rows[0]
        if (first) {
          setSelectedPhotoId(first.id)
          setView(['left', 'right', 'back'].includes(first.side) ? 'side' : 'front')
        }
      })
      .catch(() => setMessage('Foto item tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [item.id])

  useEffect(() => {
    if (!photoUrl) return
    const image = new Image()
    image.onload = () => setBitmapState({ url: photoUrl, image })
    image.src = photoUrl
    return () => {
      image.onload = null
    }
  }, [photoUrl])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !bitmap) return

    const width = Math.min(bitmap.naturalWidth || 1200, 1200)
    const height = Math.max(1, Math.round(width * (bitmap.naturalHeight / bitmap.naturalWidth)))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }

    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)

    const toPixels = (point: Point) => ({ x: point.x * width, y: point.y * height })

    if (points.length >= 4) {
      const corners = points.slice(0, 4).map(toPixels)
      context.beginPath()
      context.moveTo(corners[0].x, corners[0].y)
      for (const corner of corners.slice(1)) context.lineTo(corner.x, corner.y)
      context.closePath()
      context.strokeStyle = '#f2c14e'
      context.lineWidth = 3
      context.stroke()
    }

    if (points.length === 6) {
      const [first, second] = points.slice(4, 6).map(toPixels)
      context.strokeStyle = '#4cc38a'
      context.setLineDash([8, 6])
      context.lineWidth = 3
      context.strokeRect(
        Math.min(first.x, second.x),
        Math.min(first.y, second.y),
        Math.abs(second.x - first.x),
        Math.abs(second.y - first.y)
      )
      context.setLineDash([])
    }

    points.forEach((point, index) => {
      const pixel = toPixels(point)
      context.beginPath()
      context.arc(pixel.x, pixel.y, 11, 0, Math.PI * 2)
      context.fillStyle = index < 4 ? '#f2c14e' : '#4cc38a'
      context.fill()
      context.fillStyle = '#10201a'
      context.font = 'bold 13px sans-serif'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(String(index + 1), pixel.x, pixel.y)
    })
  }, [bitmap, points])

  useEffect(() => {
    if (dragging === null || !bitmap || !loupeRef.current) return
    const canvas = loupeRef.current
    const point = points[dragging]
    if (!point) return

    const context = canvas.getContext('2d')
    const image = canvasRef.current
    if (!context || !image) return

    const size = 128
    canvas.width = size
    canvas.height = size
    const sourceWidth = image.width * 0.16
    const sourceHeight = image.height * 0.16
    const sourceX = point.x * image.width - sourceWidth / 2
    const sourceY = point.y * image.height - sourceHeight / 2

    context.fillStyle = '#0d1916'
    context.fillRect(0, 0, size, size)
    context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, size, size)
    context.strokeStyle = '#f2c14e'
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(size / 2, 0)
    context.lineTo(size / 2, size)
    context.moveTo(0, size / 2)
    context.lineTo(size, size / 2)
    context.stroke()
  }, [dragging, points, bitmap])

  const card: CardPreset | null = useMemo(() => {
    if (cardId === 'custom') {
      const widthMm = Number(customWidth.replace(',', '.'))
      const heightMm = Number(customHeight.replace(',', '.'))
      if (!(widthMm > 0) || !(heightMm > 0)) return null
      return { id: 'custom', name: 'Kustom', widthMm, heightMm }
    }
    return CARD_PRESETS.find((preset) => preset.id === cardId) ?? null
  }, [cardId, customWidth, customHeight])

  const measurement = useMemo(() => {
    if (points.length < 6 || !card) return null
    try {
      const homography = computeHomography(
        points.slice(0, 4),
        referenceCorners(card.widthMm, card.heightMm)
      )
      if (!homography) return { error: 'Sudut kartu tidak membentuk bidang yang valid.' }

      const [first, second] = points.slice(4, 6)
      const widthMm = distanceMm(homography, first, { x: second.x, y: first.y })
      const heightMm = distanceMm(homography, first, { x: first.x, y: second.y })
      if (!(widthMm > 0) || !(heightMm > 0)) return { error: 'Tandai dua sudut barang.' }
      if (widthMm > 5000 || heightMm > 5000) return { error: 'Ukuran melebihi 5000 mm.' }

      const assessment = assessView({
        referencePx: points.slice(0, 4),
        imageSize: { w: 1, h: 1 },
      })

      return { widthMm, heightMm, assessment }
    } catch (caught) {
      return { error: caught instanceof Error ? caught.message : 'Pengukuran gagal.' }
    }
  }, [points, card])

  const quality = useMemo(() => {
    if (!measurement || 'error' in measurement) return 'rejected'
    if (shape === 'irregular') return 'estimate'
    return measurement.assessment.quality
  }, [measurement, shape])

  function pointerCoordinates(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    }
  }

  function nearestPoint(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current
    const next = pointerCoordinates(event)
    if (!canvas || !next) return -1

    const rect = canvas.getBoundingClientRect()
    let best = -1
    let bestDistance = 24
    points.forEach((point, index) => {
      const distance = Math.hypot((point.x - next.x) * rect.width, (point.y - next.y) * rect.height)
      if (distance < bestDistance) {
        best = index
        bestDistance = distance
      }
    })
    return best
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.preventDefault()
    const next = pointerCoordinates(event)
    if (!next) return

    const nearest = nearestPoint(event)
    if (nearest >= 0) {
      canvasRef.current?.setPointerCapture(event.pointerId)
      setDragging(nearest)
      return
    }
    if (points.length >= 6) return
    setPoints((current) => [...current, next])
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (dragging === null) return
    const next = pointerCoordinates(event)
    if (!next) return
    setPoints((current) => current.map((point, index) => (index === dragging ? next : point)))
  }

  function onPointerUp() {
    setDragging(null)
  }

  function switchPhoto(photo: LocalPhoto) {
    setSelectedPhotoId(photo.id)
    setPoints([])
    setView(['left', 'right', 'back'].includes(photo.side) ? 'side' : 'front')
    setMessage(null)
  }

  async function applyMeasurement() {
    if (!measurement || 'error' in measurement || !selectedPhoto) return
    if (measurement.assessment.quality === 'rejected') return

    setSaving(true)
    setMessage(null)

    const [first, second] = points.slice(4, 6)
    const horizontal = {
      start: { x: first.x, y: first.y },
      end: { x: second.x, y: first.y },
    }
    const vertical = {
      start: { x: first.x, y: first.y },
      end: { x: first.x, y: second.y },
    }
    const widthMm = roundMm(measurement.widthMm)
    const heightMm = roundMm(measurement.heightMm)
    const label = `${shapeLabels[shape]} · ${view === 'front' ? 'depan' : 'samping'}`
    const patch: MeasureApplyPatch = {}
    const rows: LocalMeasurement[] = []

    const baseRow = (
      kind: LocalMeasurement['kind'],
      measuredMm: number,
      line: { start: Point; end: Point }
    ) => ({
      id: crypto.randomUUID(),
      ownerId: visit.ownerId,
      itemId: item.id,
      photoId: selectedPhoto.id,
      kind,
      label,
      mode: 'precise' as const,
      shape,
      view,
      cardBox: null,
      objectBox: null,
      points: { corners: points.slice(0, 4), start: line.start, end: line.end },
      reference: { name: card!.name, widthMm: card!.widthMm, heightMm: card!.heightMm },
      measuredMm,
      correctedMm: null,
      quality,
      method: 'photo_manual',
      photoSha256: selectedPhoto.sha256,
      stale: false,
      version: 1,
      dirty: true,
      syncState: 'pending' as const,
      syncError: null,
      conflictServer: null,
      updatedAt: Date.now(),
    })

    if (shape === 'cylinder') {
      patch.diameterMm = widthMm
      patch.heightMm = heightMm
      rows.push(baseRow('diameter', widthMm, horizontal), baseRow('height', heightMm, vertical))
    } else if (shape === 'sphere') {
      const diameter = roundMm((measurement.widthMm + measurement.heightMm) / 2)
      patch.diameterMm = diameter
      rows.push(baseRow('diameter', diameter, horizontal))
    } else if (view === 'side') {
      patch.widthMm = widthMm
      rows.push(baseRow('width', widthMm, horizontal))
    } else {
      patch.lengthMm = widthMm
      patch.heightMm = heightMm
      rows.push(baseRow('length', widthMm, horizontal), baseRow('height', heightMm, vertical))
    }

    try {
      for (const row of rows) await saveMeasurement(row)
      await onApply(patch)
      setNotice('Dimensi dari foto diterapkan ke item. Angka masih bisa dikoreksi manual.')
      onClose()
    } catch {
      setMessage('Ukuran gagal disimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="field-screen measure-screen">
      <header className="measure-screen__head">
        <button type="button" className="field-back" onClick={onClose}>
          <ArrowLeft size={18} /> Kembali
        </button>
        <div>
          <span className="field-eyebrow">Ukur dari foto</span>
          <h2>{item.name || 'Item baru'}</h2>
        </div>
      </header>

      {message && <div className="field-inline-notice field-inline-notice--error">{message}</div>}

      {photos.length === 0 ? (
        <div className="field-empty">
          <strong>Belum ada foto item</strong>
          <span>Ambil foto sisi barang terlebih dahulu (kartu acuan ikut difoto).</span>
          <button type="button" className="field-button field-button--primary" onClick={onClose}>
            Kembali ke item
          </button>
        </div>
      ) : (
        <>
          <section className="field-card measure-screen__controls">
            <div className="measure-photo-list">
              {photos.map((photo) => (
                <PhotoThumb
                  key={photo.id}
                  photo={photo}
                  active={photo.id === selectedPhotoId}
                  onSelect={() => switchPhoto(photo)}
                />
              ))}
            </div>

            <div className="measure-choice-row">
              {SHAPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`field-choice${shape === option ? ' is-active' : ''}`}
                  onClick={() => setShape(option)}
                >
                  {shapeLabels[option]}
                </button>
              ))}
            </div>

            <div className="measure-choice-row">
              <button
                type="button"
                className={`field-choice${view === 'front' ? ' is-active' : ''}`}
                onClick={() => setView('front')}
              >
                Sisi depan
              </button>
              <button
                type="button"
                className={`field-choice${view === 'side' ? ' is-active' : ''}`}
                onClick={() => setView('side')}
              >
                Sisi samping
              </button>
            </div>

            <div className="measure-card-row">
              <label className="field-label" htmlFor="measure-card">
                Kartu acuan
              </label>
              <select
                id="measure-card"
                className="field-input"
                value={cardId}
                onChange={(event) => setCardId(event.target.value)}
              >
                {CARD_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} ({preset.widthMm} × {preset.heightMm} mm)
                  </option>
                ))}
                <option value="custom">Kustom…</option>
              </select>

              {cardId === 'custom' && (
                <div className="measure-card-custom">
                  <input
                    className="field-input"
                    inputMode="decimal"
                    value={customWidth}
                    onChange={(event) => setCustomWidth(event.target.value)}
                    aria-label="Lebar kartu (mm)"
                    placeholder="Lebar mm"
                  />
                  <input
                    className="field-input"
                    inputMode="decimal"
                    value={customHeight}
                    onChange={(event) => setCustomHeight(event.target.value)}
                    aria-label="Tinggi kartu (mm)"
                    placeholder="Tinggi mm"
                  />
                </div>
              )}
            </div>

            <p className="field-note">
              Tempel kartu rata dengan sisi barang, tegakkan kamera, lalu tandai 4 sudut kartu
              (kiri-atas → searah jarum jam) dan 2 sudut barang yang berseberangan.
            </p>
          </section>

          <div className="measure-viewport">
            {bitmap ? (
              <canvas
                ref={canvasRef}
                className="measure-canvas"
                style={{ width: `${zoom * 100}%` }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              />
            ) : (
              <div className="field-note">Memuat foto…</div>
            )}

            {dragging !== null && (
              <canvas ref={loupeRef} className="measure-loupe" aria-hidden="true" />
            )}
          </div>

          <div className="measure-actions">
            <button
              type="button"
              className="field-button"
              onClick={() => setPoints((current) => current.slice(0, -1))}
              disabled={points.length === 0}
            >
              Hapus titik
            </button>
            <button type="button" className="field-button" onClick={() => setPoints([])}>
              <RotateCcw size={15} /> Ulang
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoom((current) => Math.max(1, Number((current - 0.5).toFixed(1))))}
              disabled={zoom <= 1}
              aria-label="Perkecil"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoom((current) => Math.min(3, Number((current + 0.5).toFixed(1))))}
              disabled={zoom >= 3}
              aria-label="Perbesar"
            >
              <ZoomIn size={15} />
            </button>
          </div>

          <section className="field-card measure-result">
            {!measurement && (
              <span className="field-note">
                Titik {points.length}/6 — tandai 4 sudut kartu lalu 2 sudut barang.
              </span>
            )}

            {measurement && 'error' in measurement && (
              <div className="field-inline-notice field-inline-notice--error">
                {measurement.error}
              </div>
            )}

            {measurement && !('error' in measurement) && (
              <>
                <div className="measure-result__values">
                  <div>
                    <span>Lebar siluet</span>
                    <strong>{roundMm(measurement.widthMm)} mm</strong>
                  </div>
                  <div>
                    <span>Tinggi siluet</span>
                    <strong>{roundMm(measurement.heightMm)} mm</strong>
                  </div>
                  <div>
                    <span>Kualitas</span>
                    <strong>{qualityLabels[quality] ?? quality}</strong>
                  </div>
                </div>

                {measurement.assessment.reasons.length > 0 && (
                  <ul className="measure-result__warnings">
                    {measurement.assessment.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}

                <p className="field-note">
                  {shape === 'box' && view === 'front' && 'Mengisi panjang dan tinggi item.'}
                  {shape === 'box' && view === 'side' && 'Mengisi lebar item.'}
                  {shape === 'cylinder' && 'Mengisi diameter dan tinggi item.'}
                  {shape === 'sphere' && 'Mengisi diameter dari rata-rata siluet.'}
                  {shape === 'irregular' && 'Estimasi kotak pembatas; mengisi panjang dan tinggi.'}
                </p>

                <button
                  type="button"
                  className="field-button field-button--primary"
                  disabled={saving || measurement.assessment.quality === 'rejected'}
                  onClick={applyMeasurement}
                >
                  <Check size={16} />
                  {saving ? 'Menyimpan…' : 'Terapkan ke item'}
                </button>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function PhotoThumb({
  photo,
  active,
  onSelect,
}: {
  photo: LocalPhoto
  active: boolean
  onSelect: () => void
}) {
  const url = useMemo(() => (photo.blob ? URL.createObjectURL(photo.blob) : ''), [photo.blob])

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  return (
    <button
      type="button"
      className={`measure-photo${active ? ' is-active' : ''}`}
      onClick={onSelect}
    >
      {url ? <img src={url} alt={`Foto ${photo.side}`} /> : <span>{photo.side}</span>}
      <small>{photo.side}</small>
    </button>
  )
}
