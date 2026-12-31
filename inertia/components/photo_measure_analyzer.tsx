import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Alert, Button, InputNumber, Select, Space } from 'antd'
import { Check, ImagePlus, RotateCcw, ScanLine } from 'lucide-react'
import { detectCardQuad } from '@shared/measure/card_detection'
import { type Point } from '@shared/measure/geometry'
import { assessImageQuality } from '@shared/measure/quality'
import { shapeLabels, type ShapeKind } from '@shared/measure/shapes'
import { dimensionLabel, kindsForShape, type MeasureKind } from '@shared/measure/workflow'
import {
  cbmFromDimensionsMm,
  measurePhotoLine,
  photoCardPresets,
} from '@shared/measure/photo_analysis'

const VIEW_BOX_WIDTH = 1000
const MAX_ANALYSIS_SIDE = 1000
const MAX_MEASURE_MM = 5000
const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']
const SIDE_LABELS: Record<string, string> = {
  front: 'Depan',
  back: 'Belakang',
  left: 'Kiri',
  right: 'Kanan',
  top: 'Atas',
  bottom: 'Bawah',
  ruler: 'Penggaris',
  documentation: 'Dokumentasi',
}

export type PhotoMeasurePhoto = {
  id: string
  side: string
  label?: string
  url: string
}

export type PhotoMeasureValues = {
  shape: ShapeKind
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  photoId: string | null
}

type Values = {
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
}

type LocalPhoto = PhotoMeasurePhoto & { objectUrl: string }

type DetectionState = {
  status: 'idle' | 'detecting' | 'found' | 'failed'
  message: string
  confidence?: number
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

function normalizedPoint(event: ReactPointerEvent<HTMLDivElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect()
  return {
    x: clamp01((event.clientX - rect.left) / Math.max(1, rect.width)),
    y: clamp01((event.clientY - rect.top) / Math.max(1, rect.height)),
  }
}

function dimensionKey(kind: MeasureKind): keyof Values {
  if (kind === 'length') return 'lengthMm'
  if (kind === 'width') return 'widthMm'
  if (kind === 'height') return 'heightMm'
  return 'diameterMm'
}

function normalizeMm(value: unknown) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > MAX_MEASURE_MM) return null
  return Math.round(parsed * 10) / 10
}

function nextMissingKind(shape: ShapeKind, values: Values, current: MeasureKind): MeasureKind {
  const kinds = kindsForShape(shape)
  const index = kinds.indexOf(current)
  const ordered = [...kinds.slice(index + 1), ...kinds.slice(0, index + 1)]
  return ordered.find((kind) => values[dimensionKey(kind)] === null) ?? current
}

function cardCm(valueMm: number) {
  return (Math.round((valueMm / 10) * 100) / 100).toLocaleString('id-ID', {
    maximumFractionDigits: 2,
  })
}

export default function PhotoMeasureAnalyzer({
  photos,
  shape,
  initialValues,
  onShapeChange,
  onApply,
}: {
  photos: PhotoMeasurePhoto[]
  shape: ShapeKind
  initialValues?: Partial<Omit<PhotoMeasureValues, 'shape'>>
  onShapeChange: (shape: ShapeKind) => void
  onApply: (values: PhotoMeasureValues) => void
}) {
  const presets = useMemo(() => photoCardPresets(), [])
  const inputRef = useRef<HTMLInputElement>(null)
  const [localPhoto, setLocalPhoto] = useState<LocalPhoto | null>(null)
  const [selectedPhotoId, setSelectedPhotoId] = useState(photos[0]?.id ?? '')
  const [cardId, setCardId] = useState('ktp')
  const [customWidthCm, setCustomWidthCm] = useState<number | null>(10)
  const [customHeightCm, setCustomHeightCm] = useState<number | null>(6)
  const [values, setValues] = useState<Values>({
    lengthMm: normalizeMm(initialValues?.lengthMm),
    widthMm: normalizeMm(initialValues?.widthMm),
    heightMm: normalizeMm(initialValues?.heightMm),
    diameterMm: normalizeMm(initialValues?.diameterMm),
  })
  const [activeKind, setActiveKind] = useState<MeasureKind>(() => kindsForShape(shape)[0])
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [detection, setDetection] = useState<DetectionState>({
    status: 'idle',
    message: '',
  })
  const [corners, setCorners] = useState<Point[]>([])
  const [cornerEditMode, setCornerEditMode] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [draftLine, setDraftLine] = useState<{ start: Point; end: Point } | null>(null)
  const [lastMeasured, setLastMeasured] = useState<string | null>(null)

  const allPhotos = useMemo<PhotoMeasurePhoto[]>(
    () => (localPhoto ? [localPhoto, ...photos] : photos),
    [localPhoto, photos]
  )
  const selectedPhoto =
    allPhotos.find((photo) => photo.id === selectedPhotoId) ?? allPhotos[0] ?? null
  const selectedPhotoUrl = selectedPhoto?.url ?? ''
  const card = useMemo(() => {
    if (cardId === 'custom') {
      const widthMm = Number(customWidthCm) * 10
      const heightMm = Number(customHeightCm) * 10
      if (!(widthMm > 0) || !(heightMm > 0)) return null
      return { id: 'custom', name: 'Kustom', widthMm, heightMm }
    }
    return presets.find((preset) => preset.id === cardId) ?? presets[0]
  }, [cardId, customHeightCm, customWidthCm, presets])

  const relevantKinds = useMemo(() => kindsForShape(shape), [shape])
  const effectiveActiveKind = relevantKinds.includes(activeKind) ? activeKind : relevantKinds[0]
  const activeKindsLabel = relevantKinds.map(dimensionLabel).join(', ')
  const viewBoxHeight = useMemo(() => {
    if (!imageEl?.naturalWidth || !imageEl.naturalHeight) return VIEW_BOX_WIDTH * 0.7
    return (VIEW_BOX_WIDTH * imageEl.naturalHeight) / imageEl.naturalWidth
  }, [imageEl])

  useEffect(() => {
    return () => {
      if (localPhoto) URL.revokeObjectURL(localPhoto.objectUrl)
    }
  }, [localPhoto])

  useEffect(() => {
    if (!selectedPhotoUrl) return
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (!cancelled) setImageEl(image)
    }
    image.onerror = () => {
      if (!cancelled) {
        setImageEl(null)
        setLoadError('Foto tidak dapat dimuat. Coba pilih foto lain atau unggah ulang.')
      }
    }
    image.src = selectedPhotoUrl
    return () => {
      cancelled = true
      image.onload = null
      image.onerror = null
    }
  }, [selectedPhotoUrl])

  useEffect(() => {
    if (!imageEl) return
    let cancelled = false
    let runTimer: number | undefined
    const initTimer = window.setTimeout(() => {
      if (cancelled) return
      setCorners([])
      setCornerEditMode(false)
      setAnalysisError(null)
      if (!card) {
        setDetection({
          status: 'failed',
          message: 'Ukuran kartu kustom belum valid. Isi lebar dan tinggi kartu.',
        })
        return
      }
      if (cardId === 'custom') {
        setDetection({
          status: 'failed',
          message:
            'Kartu kustom ditandai manual. Klik 4 sudut kartu pada foto, lalu tarik garis barang.',
        })
        setCornerEditMode(true)
        return
      }
      setDetection({
        status: 'detecting',
        message: 'Memeriksa kualitas foto dan mendeteksi kartu…',
      })
      runTimer = window.setTimeout(runAnalysis, 30)
    }, 0)

    function runAnalysis() {
      if (cancelled || !imageEl || !card) return
      try {
        const scale = Math.min(
          1,
          MAX_ANALYSIS_SIDE / Math.max(imageEl.naturalWidth, imageEl.naturalHeight)
        )
        const width = Math.max(24, Math.round(imageEl.naturalWidth * scale))
        const height = Math.max(24, Math.round(imageEl.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Canvas tidak tersedia')
        context.drawImage(imageEl, 0, 0, width, height)
        const pixels = context.getImageData(0, 0, width, height)
        const quality = assessImageQuality({
          data: pixels.data,
          width,
          height,
          channels: 4,
        })
        if (quality.quality === 'rejected') {
          if (cancelled) return
          setDetection({
            status: 'failed',
            message: `Kualitas foto belum cukup: ${quality.reasons.join(' ')} Tandai 4 sudut kartu manual atau pilih foto yang lebih jelas.`,
          })
          setCornerEditMode(true)
          return
        }
        const result = detectCardQuad({
          data: pixels.data,
          width,
          height,
          channels: 4,
          cardAspect: card.widthMm / card.heightMm,
          skipQuality: true,
        })
        if (cancelled) return
        if (result) {
          setCorners(
            result.corners.map((corner) => ({
              x: clamp01(corner.x),
              y: clamp01(corner.y),
            }))
          )
          setDetection({
            status: 'found',
            confidence: result.confidence,
            message: `Kartu terdeteksi otomatis (${Math.round(result.confidence * 100)}% yakin). Pilih dimensi lalu tarik garis barang.`,
          })
          setCornerEditMode(false)
        } else {
          setDetection({
            status: 'failed',
            message:
              'Kartu tidak terdeteksi otomatis dengan cukup yakin. Tandai 4 sudut kartu manual (mulai kiri-atas, searah jarum jam).',
          })
          setCornerEditMode(true)
        }
      } catch {
        if (cancelled) return
        setDetection({
          status: 'failed',
          message: 'Analisa foto gagal di browser ini. Tandai 4 sudut kartu manual.',
        })
        setCornerEditMode(true)
      }
    }
    return () => {
      cancelled = true
      window.clearTimeout(initTimer)
      if (runTimer !== undefined) window.clearTimeout(runTimer)
    }
  }, [imageEl, card, cardId])

  function resetCardMarking() {
    setCorners([])
    setCornerEditMode(true)
    setDraftLine(null)
    setLastMeasured(null)
    setAnalysisError(null)
    setDetection({
      status: 'idle',
      message: 'Klik 4 sudut kartu acuan pada foto secara berurutan (kiri-atas, searah jarum jam).',
    })
  }

  function resetPhotoViewState() {
    setImageEl(null)
    setLoadError(null)
    setAnalysisError(null)
    setCorners([])
    setDraftLine(null)
    setDrawing(false)
    setLastMeasured(null)
    setCornerEditMode(false)
  }

  function choosePhoto(photoId: string) {
    resetPhotoViewState()
    setSelectedPhotoId(photoId)
  }

  function onUpload(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setAnalysisError('File harus berupa gambar.')
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setAnalysisError('Ukuran foto maksimal 25 MB.')
      return
    }
    const objectUrl = URL.createObjectURL(file)
    const next: LocalPhoto = {
      id: `upload:${crypto.randomUUID()}`,
      side: 'upload',
      label: file.name || 'Foto baru',
      url: objectUrl,
      objectUrl,
    }
    resetPhotoViewState()
    setLocalPhoto((previous) => {
      if (previous) URL.revokeObjectURL(previous.objectUrl)
      return next
    })
    setSelectedPhotoId(next.id)
  }

  function updateValue(kind: MeasureKind, raw: number | string | null) {
    const next = normalizeMm(raw)
    setValues((previous) => ({ ...previous, [dimensionKey(kind)]: next }))
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!imageEl || !selectedPhoto) return
    event.preventDefault()
    if (cornerEditMode) {
      if (corners.length >= 4) return
      const point = normalizedPoint(event)
      const next = [...corners, point]
      setCorners(next)
      setAnalysisError(null)
      if (next.length === 4) {
        setCornerEditMode(false)
        setDetection({
          status: 'idle',
          message: 'Sudut kartu manual siap. Pilih dimensi lalu tarik garis barang.',
        })
      }
      return
    }
    if (!card || corners.length !== 4) return
    const start = normalizedPoint(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrawing(true)
    setDraftLine({ start, end: start })
    setAnalysisError(null)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drawing || !draftLine) return
    const end = normalizedPoint(event)
    setDraftLine((previous) => (previous ? { ...previous, end } : null))
  }

  function finishLine(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drawing || !draftLine || !imageEl || !card || corners.length !== 4) return
    const end = normalizedPoint(event)
    const line = { start: draftLine.start, end }
    setDrawing(false)
    setDraftLine(null)
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // Pointer capture can already be released by the browser.
    }
    const lineLength = Math.hypot(end.x - line.start.x, end.y - line.start.y)
    if (lineLength < 0.005) {
      setAnalysisError('Tarik garis dari ujung ke ujung barang, jangan hanya klik satu titik.')
      return
    }
    const mm = measurePhotoLine({
      corners: corners as [Point, Point, Point, Point],
      imageWidth: imageEl.naturalWidth,
      imageHeight: imageEl.naturalHeight,
      card,
      line,
    })
    if (mm === null) {
      setAnalysisError('Garis terlalu pendek atau ukuran melebihi 500 cm. Ulangi tarik garis.')
      return
    }
    const nextValues = { ...values, [dimensionKey(effectiveActiveKind)]: mm }
    setValues(nextValues)
    setLastMeasured(
      `${dimensionLabel(effectiveActiveKind)} ${mm.toLocaleString('id-ID')} mm dari foto ${photoLabel(selectedPhoto)}.`
    )
    setActiveKind(nextMissingKind(shape, nextValues, effectiveActiveKind))
  }

  function photoLabel(photo: PhotoMeasurePhoto) {
    return photo.label ?? SIDE_LABELS[photo.side] ?? photo.side
  }

  function apply() {
    if (!relevantKinds.some((kind) => values[dimensionKey(kind)] !== null)) {
      setAnalysisError('Belum ada hasil ukur. Tarik garis pada foto atau isi nilai manual.')
      return
    }
    setAnalysisError(null)
    onApply({
      shape,
      lengthMm: shape === 'box' || shape === 'irregular' ? values.lengthMm : null,
      widthMm: shape === 'box' || shape === 'irregular' ? values.widthMm : null,
      heightMm: shape === 'sphere' ? null : values.heightMm,
      diameterMm: shape === 'cylinder' || shape === 'sphere' ? values.diameterMm : null,
      photoId: selectedPhoto && !selectedPhoto.id.startsWith('upload:') ? selectedPhoto.id : null,
    })
  }

  const cbm = cbmFromDimensionsMm({
    shape,
    lengthMm: values.lengthMm,
    widthMm: values.widthMm,
    heightMm: values.heightMm,
    diameterMm: values.diameterMm,
  })
  const cardComplete = corners.length === 4
  const instruction = !selectedPhoto
    ? 'Pilih foto lapangan atau ambil/unggah foto baru yang menampilkan barang dan kartu acuan.'
    : loadError
      ? loadError
      : cornerEditMode && !cardComplete
        ? `Klik sudut kartu ke-${corners.length + 1} dari 4 (mulai kiri-atas, searah jarum jam).`
        : !cardComplete
          ? 'Tandai 4 sudut kartu acuan terlebih dahulu.'
          : `Pilih dimensi, lalu tarik garis dari ujung ke ujung ${dimensionLabel(effectiveActiveKind)} pada foto.`

  return (
    <div className="photo-measure">
      <div className="photo-measure__photos">
        {allPhotos.map((photo) => {
          const active = selectedPhoto?.id === photo.id
          return (
            <button
              key={photo.id}
              type="button"
              className={`photo-measure-thumb${active ? ' is-active' : ''}`}
              onClick={() => choosePhoto(photo.id)}
              aria-pressed={active}
              aria-label={`Pilih foto ${photoLabel(photo)}`}
            >
              <img src={photo.url} alt="" />
              <span>{photoLabel(photo)}</span>
            </button>
          )
        })}
        <input
          ref={inputRef}
          className="file-input-hidden"
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => {
            onUpload(event.target.files?.[0])
            event.target.value = ''
          }}
        />
        <Button icon={<ImagePlus size={16} />} onClick={() => inputRef.current?.click()}>
          Ambil / pilih foto
        </Button>
      </div>

      <div className="photo-measure__settings">
        <label className="photo-measure__field">
          <span>Bentuk barang</span>
          <Select
            value={shape}
            onChange={(value) => {
              onShapeChange(value)
              const kinds = kindsForShape(value)
              if (!kinds.includes(activeKind)) setActiveKind(kinds[0])
            }}
            options={SHAPES.map((item) => ({
              value: item,
              label: shapeLabels[item] ?? item,
            }))}
          />
        </label>
        <label className="photo-measure__field">
          <span>Kartu acuan</span>
          <Select
            value={cardId}
            onChange={(value) => {
              setCardId(value)
              setCorners([])
              setDraftLine(null)
              setLastMeasured(null)
            }}
            options={[
              ...presets.map((preset) => ({
                value: preset.id,
                label: `${preset.name} (${cardCm(preset.widthMm)} × ${cardCm(preset.heightMm)} cm)`,
              })),
              { value: 'custom', label: 'Kustom' },
            ]}
          />
        </label>
        {cardId === 'custom' && (
          <>
            <label className="photo-measure__field">
              <span>Lebar kartu (cm)</span>
              <InputNumber
                min={0.1}
                max={100}
                step={0.1}
                value={customWidthCm}
                onChange={(value) => setCustomWidthCm(value)}
                style={{ width: '100%' }}
              />
            </label>
            <label className="photo-measure__field">
              <span>Tinggi kartu (cm)</span>
              <InputNumber
                min={0.1}
                max={100}
                step={0.1}
                value={customHeightCm}
                onChange={(value) => setCustomHeightCm(value)}
                style={{ width: '100%' }}
              />
            </label>
          </>
        )}
      </div>

      <Alert
        type={
          detection.status === 'failed'
            ? 'warning'
            : detection.status === 'found'
              ? 'success'
              : 'info'
        }
        showIcon
        message={detection.message || 'Pilih foto untuk mulai analisa.'}
      />

      {selectedPhoto && !loadError ? (
        <div className="photo-measure-viewer">
          <div
            className={`photo-measure-stage${cornerEditMode ? ' is-marking' : ''}${
              drawing ? ' is-drawing' : ''
            }`}
            style={{
              aspectRatio: imageEl ? `${imageEl.naturalWidth} / ${imageEl.naturalHeight}` : '4 / 3',
              maxWidth: imageEl
                ? `${Math.round(560 * (imageEl.naturalWidth / imageEl.naturalHeight))}px`
                : undefined,
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={finishLine}
            onPointerCancel={finishLine}
            role="application"
            aria-label={`Area analisa foto ${photoLabel(selectedPhoto)}. ${instruction}`}
          >
            <img
              src={selectedPhoto.url}
              alt={`Foto barang ${photoLabel(selectedPhoto)}`}
              draggable={false}
            />
            {imageEl && (
              <svg
                className="photo-measure-overlay"
                viewBox={`0 0 ${VIEW_BOX_WIDTH} ${viewBoxHeight}`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {[1 / 3, 2 / 3].map((fraction) => (
                  <g key={fraction}>
                    <line
                      x1={fraction * VIEW_BOX_WIDTH}
                      y1={0}
                      x2={fraction * VIEW_BOX_WIDTH}
                      y2={viewBoxHeight}
                      className="photo-measure-guide"
                    />
                    <line
                      x1={0}
                      y1={fraction * viewBoxHeight}
                      x2={VIEW_BOX_WIDTH}
                      y2={fraction * viewBoxHeight}
                      className="photo-measure-guide"
                    />
                  </g>
                ))}
                {corners.length >= 2 && (
                  <polygon
                    points={corners
                      .map((point) => `${point.x * VIEW_BOX_WIDTH},${point.y * viewBoxHeight}`)
                      .join(' ')}
                    className="photo-measure-card"
                  />
                )}
                {corners.map((point, index) => (
                  <circle
                    key={`${index}-${point.x}-${point.y}`}
                    cx={point.x * VIEW_BOX_WIDTH}
                    cy={point.y * viewBoxHeight}
                    r={11}
                    className="photo-measure-corner"
                  />
                ))}
                {draftLine && (
                  <line
                    x1={draftLine.start.x * VIEW_BOX_WIDTH}
                    y1={draftLine.start.y * viewBoxHeight}
                    x2={draftLine.end.x * VIEW_BOX_WIDTH}
                    y2={draftLine.end.y * viewBoxHeight}
                    className="photo-measure-line"
                  />
                )}
              </svg>
            )}
          </div>
          <p className="photo-measure__hint">{instruction}</p>
          <Space wrap>
            <Button icon={<ScanLine size={16} />} onClick={resetCardMarking}>
              Tandai 4 sudut kartu manual
            </Button>
            <Button
              icon={<RotateCcw size={16} />}
              onClick={() => {
                setDraftLine(null)
                setLastMeasured(null)
                setAnalysisError(null)
              }}
            >
              Hapus garis
            </Button>
          </Space>
        </div>
      ) : (
        <div className="photo-measure-empty">
          <p>{instruction}</p>
        </div>
      )}

      <div className="photo-measure__dimensions" role="group" aria-label="Dimensi yang diukur">
        {relevantKinds.map((kind) => {
          const value = values[dimensionKey(kind)]
          return (
            <div
              className={`photo-measure-dimension${effectiveActiveKind === kind ? ' is-active' : ''}`}
              key={kind}
            >
              <button
                type="button"
                className="photo-measure-dimension__label"
                onClick={() => setActiveKind(kind)}
                aria-pressed={effectiveActiveKind === kind}
              >
                {dimensionLabel(kind)}
              </button>
              <InputNumber
                min={0.1}
                max={MAX_MEASURE_MM}
                step={0.1}
                controls={false}
                value={value}
                placeholder="mm"
                addonAfter="mm"
                onChange={(next) => updateValue(kind, next)}
                aria-label={`${dimensionLabel(kind)} dalam mm`}
                style={{ width: '100%' }}
              />
            </div>
          )
        })}
      </div>

      {analysisError && <Alert type="error" showIcon message={analysisError} />}
      {lastMeasured && <Alert type="success" showIcon message={lastMeasured} />}

      <div className="photo-measure__footer">
        <div>
          <span className="photo-measure__cbm-label">Volume otomatis (CBM)</span>
          <strong>{cbm > 0 ? cbm.toFixed(6) : '—'}</strong>
          <span className="photo-measure__cbm-note">Dimensi: {activeKindsLabel || '-'}</span>
        </div>
        <Space wrap>
          <span className={`status-tag status-tag--${cardComplete ? 'success' : 'warning'}`}>
            {cardComplete ? 'Kartu siap' : 'Kartu belum ditandai'}
          </span>
          <Button type="primary" icon={<Check size={16} />} onClick={apply}>
            Pakai hasil ukur
          </Button>
        </Space>
      </div>
    </div>
  )
}
