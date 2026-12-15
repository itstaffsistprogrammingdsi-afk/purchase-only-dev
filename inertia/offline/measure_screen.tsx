import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, HelpCircle, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import {
  boundingBoxMm,
  computeHomography,
  referenceCorners,
  scaleFromReferenceBox,
  sizeFromBoxMm,
  type Point,
} from '@shared/measure/geometry'
import { assessView } from '@shared/measure/quality'
import { shapeLabels, type ShapeKind, type ViewKind } from '@shared/measure/shapes'
import MeasureGuide, { ShapePreview } from './measure_guide'
import {
  getMeta,
  listPhotos,
  saveMeasurement,
  setMeta,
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

type Box = { x: number; y: number; width: number; height: number }
type Handle = 'move' | 'tl' | 'tr' | 'bl' | 'br'
type Mode = 'quick' | 'precise'
type Step = 'card' | 'object' | 'result'
type Kind = 'length' | 'width' | 'height' | 'diameter'

type CardPreset = { id: string; name: string; widthMm: number; heightMm: number }

const CARD_PRESETS: CardPreset[] = [
  { id: 'ktp', name: 'KTP / kartu ATM', widthMm: 85.6, heightMm: 53.98 },
  { id: 'a4', name: 'Kertas A4', widthMm: 297, heightMm: 210 },
]

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']
const VIEW_BOX_WIDTH = 1000
const HANDLE_RADIUS = 26
const HANDLE_HIT = 65

const qualityLabels: Record<string, string> = {
  good: 'Baik',
  fair: 'Cukup',
  estimate: 'Estimasi',
  rejected: 'Perlu diulang',
}

const defaultBox = (): Box => ({ x: 0.28, y: 0.3, width: 0.44, height: 0.4 })

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function boxCorners(box: Box): Point[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ]
}

function roundMm(value: number) {
  return Math.round(value)
}

function mappingFor(shape: ShapeKind, view: ViewKind): Kind[] {
  if (shape === 'cylinder') return ['diameter', 'height']
  if (shape === 'sphere') return ['diameter']
  if (view === 'side') return ['width']
  return shape === 'irregular' ? ['length', 'height'] : ['length', 'height']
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
  const [mode, setMode] = useState<Mode>('quick')
  const [step, setStep] = useState<Step>('card')
  const [cardId, setCardId] = useState('ktp')
  const [customWidth, setCustomWidth] = useState('100')
  const [customHeight, setCustomHeight] = useState('60')
  const [cardBox, setCardBox] = useState<Box>(defaultBox)
  const [objectBox, setObjectBox] = useState<Box>(defaultBox)
  const [corners, setCorners] = useState<Point[]>([])
  const [drag, setDrag] = useState<
    | { kind: 'box'; target: 'card' | 'object'; handle: Handle }
    | { kind: 'corner'; index: number }
    | null
  >(null)
  const [zoom, setZoom] = useState(1)
  const [bitmapState, setBitmapState] = useState<{
    url: string
    image: HTMLImageElement
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [showHand, setShowHand] = useState(false)
  const [fields, setFields] = useState<Record<Kind, string>>({
    length: '',
    width: '',
    height: '',
    diameter: '',
  })

  const viewportRef = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const previousStep = useRef<Step>(step)
  const loupeRef = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const handTimer = useRef<number | null>(null)

  const selectedPhoto = photos.find((photo) => photo.id === selectedPhotoId) ?? null

  const photoUrl = useMemo(
    () => (selectedPhoto?.blob ? URL.createObjectURL(selectedPhoto.blob) : ''),
    [selectedPhoto]
  )

  const bitmap = bitmapState && bitmapState.url === photoUrl ? bitmapState.image : null

  const viewBoxHeight = useMemo(() => {
    if (!bitmap?.naturalWidth || !bitmap.naturalHeight) return VIEW_BOX_WIDTH * 0.7
    return (VIEW_BOX_WIDTH * bitmap.naturalHeight) / bitmap.naturalWidth
  }, [bitmap])

  const imageAspect = bitmap ? `${bitmap.naturalWidth} / ${bitmap.naturalHeight}` : '10 / 7'

  const pixelPoint = (point: Point, height: number): Point => ({
    x: point.x * VIEW_BOX_WIDTH,
    y: point.y * height,
  })

  const pixelBox = (box: Box, height: number): Box => ({
    x: box.x * VIEW_BOX_WIDTH,
    y: box.y * height,
    width: box.width * VIEW_BOX_WIDTH,
    height: box.height * height,
  })

  const card: CardPreset | null = useMemo(() => {
    if (cardId === 'custom') {
      const widthMm = Number(customWidth.replace(',', '.'))
      const heightMm = Number(customHeight.replace(',', '.'))
      if (!(widthMm > 0) || !(heightMm > 0)) return null
      return { id: 'custom', name: 'Kustom', widthMm, heightMm }
    }
    return CARD_PRESETS.find((preset) => preset.id === cardId) ?? null
  }, [cardId, customWidth, customHeight])

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl)
    }
  }, [photoUrl])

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
    if (previousStep.current === step) return
    previousStep.current = step
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const behavior: ScrollBehavior = reduce ? 'auto' : 'smooth'
    if (step === 'result') {
      resultRef.current?.scrollIntoView({ block: 'start', behavior })
    } else {
      viewportRef.current?.scrollIntoView({ block: 'center', behavior })
    }
  }, [step])

  useEffect(() => {
    getMeta<boolean>('measureGuideSeen')
      .then((seen) => {
        if (!seen) setGuideOpen(true)
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    return () => {
      if (handTimer.current) window.clearTimeout(handTimer.current)
    }
  }, [])

  const assessment = useMemo(() => {
    if (!card) return null
    if (mode === 'quick') {
      const scale = scaleFromReferenceBox(pixelBox(cardBox, viewBoxHeight), card)
      if (!scale) return null
      return assessView({
        referencePx: boxCorners(pixelBox(cardBox, viewBoxHeight)),
        imageSize: { w: VIEW_BOX_WIDTH, h: viewBoxHeight },
        scale,
      })
    }
    if (corners.length !== 4) return null
    return assessView({
      referencePx: corners.map((point) => pixelPoint(point, viewBoxHeight)),
      imageSize: { w: VIEW_BOX_WIDTH, h: viewBoxHeight },
    })
  }, [card, mode, cardBox, corners, viewBoxHeight])

  const measurement = useMemo(() => {
    if (!card || step === 'card') return null

    if (mode === 'quick') {
      const scale = scaleFromReferenceBox(pixelBox(cardBox, viewBoxHeight), card)
      if (!scale) return { error: 'Kotak kartu belum valid.' }
      const size = sizeFromBoxMm(scale, pixelBox(objectBox, viewBoxHeight))
      if (!size) return { error: 'Kotak barang belum valid.' }
      if (size.widthMm > 5000 || size.heightMm > 5000) {
        return { error: 'Ukuran melebihi 5000 mm.' }
      }
      return { widthMm: size.widthMm, heightMm: size.heightMm }
    }

    if (corners.length !== 4) return { error: 'Tandai empat sudut kartu.' }
    const homography = computeHomography(
      corners.map((point) => pixelPoint(point, viewBoxHeight)),
      referenceCorners(card.widthMm, card.heightMm)
    )
    if (!homography) return { error: 'Sudut kartu tidak membentuk bidang valid.' }
    const size = boundingBoxMm(homography, boxCorners(pixelBox(objectBox, viewBoxHeight)))
    if (!(size.widthMm > 0) || !(size.heightMm > 0)) {
      return { error: 'Kotak barang belum valid.' }
    }
    if (size.widthMm > 5000 || size.heightMm > 5000) {
      return { error: 'Ukuran melebihi 5000 mm.' }
    }
    return { widthMm: size.widthMm, heightMm: size.heightMm }
  }, [card, mode, cardBox, corners, objectBox, step, viewBoxHeight])

  const quality = useMemo(() => {
    if (step === 'card') return assessment?.quality ?? null
    if (!measurement || 'error' in measurement) return 'rejected'
    if (shape === 'irregular') return 'estimate'
    return assessment?.quality ?? 'good'
  }, [step, assessment, measurement, shape])

  const relevantKinds = mappingFor(shape, view)

  const cbmPreview = useMemo(() => {
    const value = (kind: Kind) => Number(fields[kind].replace(',', '.')) || 0
    if (shape === 'cylinder') {
      const diameter = value('diameter')
      const height = value('height')
      return diameter && height ? (diameter * diameter * height) / 1_000_000_000 : null
    }
    if (shape === 'sphere') {
      const diameter = value('diameter')
      return diameter ? diameter ** 3 / 1_000_000_000 : null
    }
    const length = value('length')
    const width = view === 'front' ? Number(item.widthMm) || 0 : value('width')
    const height = value('height')
    return length && width && height ? (length * width * height) / 1_000_000_000 : null
  }, [fields, shape, view, item.widthMm])

  const hint =
    mode === 'precise' && step === 'card'
      ? 'Tandai 4 sudut kartu: kiri-atas, lalu searah jarum jam'
      : step === 'card'
        ? 'Geser kotak kuning sampai pas di tepi kartu'
        : step === 'object'
          ? 'Geser kotak hijau sampai memuat seluruh barang'
          : 'Periksa hasil, edit bila perlu, lalu Terapkan'

  function rememberHand() {
    getMeta<boolean>('measureHandSeen')
      .then((seen) => {
        if (seen) return
        setShowHand(true)
        void setMeta('measureHandSeen', true)
        handTimer.current = window.setTimeout(() => setShowHand(false), 1800)
      })
      .catch(() => undefined)
  }

  function normalizedPoint(event: React.PointerEvent<HTMLDivElement>): Point | null {
    const viewport = viewportRef.current
    if (!viewport) return null
    const rect = viewport.getBoundingClientRect()
    const width = viewport.scrollWidth || rect.width
    const height = viewport.scrollHeight || rect.height
    if (!(width > 0) || !(height > 0)) return null
    return {
      x: clamp((event.clientX - rect.left + viewport.scrollLeft) / width, 0, 1),
      y: clamp((event.clientY - rect.top + viewport.scrollTop) / height, 0, 1),
    }
  }

  function distanceUnits(a: Point, b: Point) {
    const dx = (a.x - b.x) * VIEW_BOX_WIDTH
    const dy = (a.y - b.y) * viewBoxHeight
    return Math.hypot(dx, dy)
  }

  function handleAt(box: Box, point: Point): Handle | null {
    const handles: [Handle, Point][] = [
      ['tl', { x: box.x, y: box.y }],
      ['tr', { x: box.x + box.width, y: box.y }],
      ['bl', { x: box.x, y: box.y + box.height }],
      ['br', { x: box.x + box.width, y: box.y + box.height }],
    ]
    for (const [handle, corner] of handles) {
      if (distanceUnits(corner, point) <= HANDLE_HIT) return handle
    }
    if (
      point.x >= box.x &&
      point.x <= box.x + box.width &&
      point.y >= box.y &&
      point.y <= box.y + box.height
    ) {
      return 'move'
    }
    return null
  }

  function activeBox(): { target: 'card' | 'object'; box: Box } | null {
    if (step === 'card' && mode === 'quick') return { target: 'card', box: cardBox }
    if (step === 'object') return { target: 'object', box: objectBox }
    return null
  }

  function resizeBox(box: Box, handle: Handle, point: Point): Box {
    const min = 0.05
    if (handle === 'move') {
      return {
        ...box,
        x: clamp(point.x - box.width / 2, 0, 1 - box.width),
        y: clamp(point.y - box.height / 2, 0, 1 - box.height),
      }
    }

    const left = handle.includes('l') ? clamp(point.x, 0, box.x + box.width - min) : box.x
    const right = handle.includes('r') ? clamp(point.x, box.x + min, 1) : box.x + box.width
    const top = handle.includes('t') ? clamp(point.y, 0, box.y + box.height - min) : box.y
    const bottom = handle.includes('b') ? clamp(point.y, box.y + min, 1) : box.y + box.height

    return { x: left, y: top, width: right - left, height: bottom - top }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const point = normalizedPoint(event)
    if (!point) return

    pointers.current.set(event.pointerId, point)
    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()]
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      if (distance > 0) {
        pinch.current = { distance, zoom }
        setDrag(null)
      }
      return
    }

    if (mode === 'precise' && step === 'card') {
      const index = corners.findIndex((corner) => distanceUnits(corner, point) <= HANDLE_HIT)
      if (index >= 0) {
        setDrag({ kind: 'corner', index })
        rememberHand()
        return
      }
      if (corners.length < 4) {
        setCorners((current) => [...current, point])
        rememberHand()
      }
      return
    }

    const active = activeBox()
    if (!active) return
    const handle = handleAt(active.box, point)
    if (!handle) return

    setDrag({ kind: 'box', target: active.target, handle })
    rememberHand()
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const point = normalizedPoint(event)
    if (!point) return
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, point)

    if (pointers.current.size === 2 && pinch.current) {
      const [first, second] = [...pointers.current.values()]
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      if (distance > 0) {
        const next = pinch.current.zoom * (distance / pinch.current.distance)
        setZoom(Number(clamp(next, 1, 3).toFixed(2)))
      }
      return
    }

    if (!drag) return

    if (drag.kind === 'corner') {
      setCorners((current) =>
        current.map((corner, index) =>
          index === drag.index ? { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) } : corner
        )
      )
      return
    }

    if (drag.target === 'card') {
      setCardBox((current) => resizeBox(current, drag.handle, point))
    } else {
      setObjectBox((current) => resizeBox(current, drag.handle, point))
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    setDrag(null)
  }

  useEffect(() => {
    if (!drag || drag.kind !== 'box' || drag.handle === 'move' || !bitmap || !loupeRef.current) {
      return
    }
    const canvas = loupeRef.current
    const size = 128
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) return

    const box = drag.target === 'card' ? cardBox : objectBox
    const corner =
      drag.handle === 'tl'
        ? { x: box.x, y: box.y }
        : drag.handle === 'tr'
          ? { x: box.x + box.width, y: box.y }
          : drag.handle === 'bl'
            ? { x: box.x, y: box.y + box.height }
            : { x: box.x + box.width, y: box.y + box.height }

    const sourceWidth = bitmap.naturalWidth * 0.16
    const sourceHeight = bitmap.naturalHeight * 0.16
    const sourceX = corner.x * bitmap.naturalWidth - sourceWidth / 2
    const sourceY = corner.y * bitmap.naturalHeight - sourceHeight / 2

    context.fillStyle = '#0d1916'
    context.fillRect(0, 0, size, size)
    context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, size, size)
    context.strokeStyle = '#4cc38a'
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(size / 2, 0)
    context.lineTo(size / 2, size)
    context.moveTo(0, size / 2)
    context.lineTo(size, size / 2)
    context.stroke()
  }, [drag, bitmap, cardBox, objectBox])

  function switchMode(next: Mode) {
    setMode(next)
    setStep('card')
    setCorners([])
    setFields({ length: '', width: '', height: '', diameter: '' })
  }

  function switchPhoto(photo: LocalPhoto) {
    setSelectedPhotoId(photo.id)
    setStep('card')
    setCorners([])
    setCardBox(defaultBox())
    setObjectBox(defaultBox())
    setFields({ length: '', width: '', height: '', diameter: '' })
    setMessage(null)
    setView(['left', 'right', 'back'].includes(photo.side) ? 'side' : 'front')
  }

  function cardReady() {
    if (!card || !assessment) return false
    return assessment.quality !== 'rejected'
  }

  function openResult() {
    if (!measurement || 'error' in measurement || !assessment) {
      const detail = measurement && 'error' in measurement ? measurement.error : null
      setMessage(detail || 'Ukuran belum valid. Periksa kotak kartu dan barang.')
      return
    }
    if (assessment.quality === 'rejected') {
      setMessage('Kotak kartu belum lolos. Perbaiki dulu sebelum lanjut.')
      return
    }

    const widthMm = roundMm(measurement.widthMm)
    const heightMm = roundMm(measurement.heightMm)
    const next: Record<Kind, string> = { length: '', width: '', height: '', diameter: '' }
    if (shape === 'cylinder') {
      next.diameter = String(widthMm)
      next.height = String(heightMm)
    } else if (shape === 'sphere') {
      next.diameter = String(roundMm((measurement.widthMm + measurement.heightMm) / 2))
    } else if (view === 'side') {
      next.width = String(widthMm)
    } else {
      next.length = String(widthMm)
      next.height = String(heightMm)
    }

    setFields(next)
    setStep('result')
    setMessage(null)
  }

  async function applyMeasurement() {
    if (!measurement || 'error' in measurement || !selectedPhoto || !card) return

    const parsed: Record<Kind, number | null> = {
      length: Number(fields.length.replace(',', '.')) || null,
      width: Number(fields.width.replace(',', '.')) || null,
      height: Number(fields.height.replace(',', '.')) || null,
      diameter: Number(fields.diameter.replace(',', '.')) || null,
    }

    for (const kind of relevantKinds) {
      if (!parsed[kind] || parsed[kind]! <= 0) {
        setMessage('Isi semua angka yang diperlukan sebelum menerapkan.')
        return
      }
    }

    const measured: Record<Kind, number> = {
      length: roundMm(measurement.widthMm),
      width: roundMm(measurement.widthMm),
      height: roundMm(measurement.heightMm),
      diameter: roundMm((measurement.widthMm + measurement.heightMm) / 2),
    }
    if (shape === 'cylinder') measured.height = roundMm(measurement.heightMm)
    if (shape === 'sphere')
      measured.diameter = roundMm((measurement.widthMm + measurement.heightMm) / 2)

    const horizontal = {
      start: { x: objectBox.x, y: objectBox.y },
      end: { x: objectBox.x + objectBox.width, y: objectBox.y },
    }
    const vertical = {
      start: { x: objectBox.x, y: objectBox.y },
      end: { x: objectBox.x, y: objectBox.y + objectBox.height },
    }

    const rows: LocalMeasurement[] = relevantKinds.map((kind) => {
      const line = kind === 'height' ? vertical : horizontal
      const measuredMm = measured[kind]
      const correctedMm = parsed[kind] !== measuredMm ? parsed[kind] : null

      return {
        id: crypto.randomUUID(),
        ownerId: visit.ownerId,
        itemId: item.id,
        photoId: selectedPhoto.id,
        kind,
        label: `${shapeLabels[shape]} · ${view === 'front' ? 'depan' : 'samping'} · ${mode}`,
        mode,
        shape,
        view,
        cardBox: mode === 'quick' ? cardBox : null,
        objectBox,
        points: mode === 'precise' ? { corners, start: line.start, end: line.end } : null,
        reference: { name: card.name, widthMm: card.widthMm, heightMm: card.heightMm },
        measuredMm,
        correctedMm,
        quality: quality ?? 'estimate',
        method: 'photo_manual',
        photoSha256: selectedPhoto.sha256,
        stale: false,
        version: 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        conflictServer: null,
        updatedAt: Date.now(),
      }
    })

    setSaving(true)
    setMessage(null)
    try {
      for (const row of rows) await saveMeasurement(row)
      const patch: MeasureApplyPatch = {}
      if (parsed.length) patch.lengthMm = parsed.length
      if (parsed.width) patch.widthMm = parsed.width
      if (parsed.height) patch.heightMm = parsed.height
      if (parsed.diameter) patch.diameterMm = parsed.diameter
      await onApply(patch)
      setNotice('Dimensi dari foto diterapkan. Angka bisa dikoreksi manual bila perlu.')
      onClose()
    } catch {
      setMessage('Ukuran gagal disimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  function finishGuide(skipped: boolean) {
    setGuideOpen(false)
    setMeta('measureGuideSeen', true).catch(() => undefined)
    if (skipped) setNotice('Panduan dilewati. Buka lagi lewat tombol ? kapan saja.')
  }

  const boxForRender = step === 'card' && mode === 'quick' ? cardBox : objectBox
  const showObjectBox = step === 'object' || step === 'result'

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
        <button
          type="button"
          className="measure-help"
          onClick={() => setGuideOpen(true)}
          aria-label="Buka panduan ukur"
        >
          <HelpCircle size={20} />
        </button>
      </header>

      <div className="measure-hint" role="status">
        {hint}
      </div>

      {message && <div className="field-inline-notice field-inline-notice--error">{message}</div>}

      {photos.length === 0 ? (
        <div className="field-empty">
          <strong>Belum ada foto item</strong>
          <span>Ambil foto sisi barang terlebih dahulu; sertakan kartu acuan di foto.</span>
          <button type="button" className="field-button field-button--primary" onClick={onClose}>
            Kembali ke item dan ambil foto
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

            <div className="measure-choice-row measure-shape-row">
              {SHAPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`field-choice measure-shape${shape === option ? ' is-active' : ''}`}
                  onClick={() => setShape(option)}
                >
                  <ShapePreview shape={option} />
                  <span>{shapeLabels[option]}</span>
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

            <p className="field-note">Kartu menempel rata di sisi barang. Mode cepat: 2 kotak.</p>
          </section>

          <div className="measure-viewport-frame" style={{ aspectRatio: imageAspect }}>
            <div
              ref={viewportRef}
              className="measure-viewport"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <div className="measure-stage" style={{ width: `${zoom * 100}%` }}>
                {bitmap && photoUrl ? (
                  <img src={photoUrl} alt="Foto barang dengan kartu acuan" draggable={false} />
                ) : (
                  <div className="field-note">Memuat foto…</div>
                )}

                <svg
                  className="measure-overlay"
                  viewBox={`0 0 ${VIEW_BOX_WIDTH} ${viewBoxHeight}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {mode === 'precise' && corners.length > 0 && (
                    <polygon
                      points={corners
                        .map((point) => `${point.x * VIEW_BOX_WIDTH},${point.y * viewBoxHeight}`)
                        .join(' ')}
                      className="measure-polygon"
                    />
                  )}

                  {mode === 'precise' &&
                    corners.map((point, index) => (
                      <g key={`${point.x}-${point.y}-${index}`}>
                        <circle
                          cx={point.x * VIEW_BOX_WIDTH}
                          cy={point.y * viewBoxHeight}
                          r={HANDLE_RADIUS}
                          className="measure-handle"
                        />
                        <text
                          x={point.x * VIEW_BOX_WIDTH}
                          y={point.y * viewBoxHeight + 5}
                          className="measure-handle-text"
                        >
                          {index + 1}
                        </text>
                      </g>
                    ))}

                  {(step === 'card' || showObjectBox) && (
                    <BoxShape
                      box={mode === 'precise' && step === 'card' ? null : boxForRender}
                      viewBoxHeight={viewBoxHeight}
                      variant={step === 'card' ? 'card' : 'object'}
                      handles={step !== 'result'}
                    />
                  )}
                </svg>

                {showHand && (
                  <div className="measure-hand" aria-hidden="true">
                    <span />
                    Tarik sudut atau kotak
                  </div>
                )}
              </div>

              {drag && drag.kind === 'box' && drag.handle !== 'move' && (
                <canvas ref={loupeRef} className="measure-loupe" aria-hidden="true" />
              )}
            </div>
          </div>

          <div className="measure-actions">
            <button
              type="button"
              className="field-button"
              onClick={() => {
                setCorners([])
                setCardBox(defaultBox())
                setObjectBox(defaultBox())
                setFields({ length: '', width: '', height: '', diameter: '' })
                setStep('card')
                setMessage(null)
              }}
            >
              <RotateCcw size={15} /> Ulang
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoom((current) => Math.max(1, Number((current - 0.25).toFixed(2))))}
              disabled={zoom <= 1}
              aria-label="Perkecil"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoom((current) => Math.min(3, Number((current + 0.25).toFixed(2))))}
              disabled={zoom >= 3}
              aria-label="Perbesar"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="field-link-button measure-mode-link"
              onClick={() => switchMode(mode === 'quick' ? 'precise' : 'quick')}
            >
              {mode === 'quick' ? 'Foto miring? Pakai mode presisi' : 'Kembali ke mode cepat'}
            </button>
          </div>

          <section className="field-card measure-result" ref={resultRef}>
            {step !== 'result' && (
              <div className="measure-result__meta">
                <span>
                  Langkah {step === 'card' ? '1' : '2'} dari 2 ·{' '}
                  {mode === 'quick' ? 'Mode cepat' : 'Mode presisi'}
                </span>
                {assessment && (
                  <strong className={`measure-quality is-${assessment.quality}`}>
                    {qualityLabels[assessment.quality] ?? assessment.quality}
                  </strong>
                )}
              </div>
            )}

            {step !== 'result' &&
              (assessment?.quality === 'fair' || assessment?.quality === 'rejected') && (
                <>
                  <ul className="measure-result__warnings">
                    {assessment.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="field-link-button"
                    onClick={() => setGuideOpen(true)}
                  >
                    Kenapa ukuran meleset?
                  </button>
                </>
              )}

            {step !== 'result' && (
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={() => {
                  if (step === 'card') {
                    if (mode === 'quick' && !cardReady()) {
                      setMessage('Kotak kartu belum pas atau terlalu kecil di foto.')
                      return
                    }
                    if (mode === 'precise' && corners.length !== 4) {
                      setMessage('Tandai empat sudut kartu terlebih dahulu.')
                      return
                    }
                    setStep('object')
                    return
                  }
                  openResult()
                }}
              >
                {step === 'card' ? 'Lanjut ke barang' : 'Lihat hasil'}
              </button>
            )}

            {step === 'result' && measurement && 'error' in measurement && (
              <div className="field-inline-notice field-inline-notice--error">
                {measurement.error}
              </div>
            )}

            {step === 'result' && measurement && !('error' in measurement) && (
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
                    <strong className={`measure-quality is-${quality ?? 'fair'}`}>
                      {quality ? (qualityLabels[quality] ?? quality) : '-'}
                    </strong>
                  </div>
                </div>

                <div className="measure-field-grid">
                  {relevantKinds.map((kind) => (
                    <label key={kind} className="measure-field">
                      <span>
                        {kind === 'length'
                          ? 'Panjang'
                          : kind === 'width'
                            ? 'Lebar'
                            : kind === 'height'
                              ? 'Tinggi'
                              : 'Diameter'}{' '}
                        (mm)
                      </span>
                      <input
                        className="field-input"
                        inputMode="decimal"
                        value={fields[kind]}
                        onChange={(event) =>
                          setFields((current) => ({ ...current, [kind]: event.target.value }))
                        }
                      />
                    </label>
                  ))}
                </div>

                <p className="field-note">
                  Perkiraan CBM:{' '}
                  {cbmPreview === null ? 'lengkapi angka' : `${cbmPreview.toFixed(6)} m³`} · Bukan
                  angka final untuk master produk.
                </p>

                {assessment?.reasons.length ? (
                  <ul className="measure-result__warnings">
                    {assessment.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                ) : null}

                <div className="measure-result__actions">
                  <button type="button" className="field-button" onClick={() => setStep('object')}>
                    Ubah kotak
                  </button>
                  <button
                    type="button"
                    className="field-button field-button--primary"
                    disabled={saving || quality === 'rejected'}
                    onClick={applyMeasurement}
                  >
                    <Check size={16} />
                    {saving ? 'Menyimpan…' : 'Terapkan ke item'}
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {guideOpen && <MeasureGuide onClose={finishGuide} />}
    </div>
  )
}

function BoxShape({
  box,
  viewBoxHeight,
  variant,
  handles,
}: {
  box: Box | null
  viewBoxHeight: number
  variant: 'card' | 'object'
  handles: boolean
}) {
  if (!box) return null
  const x = box.x * VIEW_BOX_WIDTH
  const y = box.y * viewBoxHeight
  const width = box.width * VIEW_BOX_WIDTH
  const height = box.height * viewBoxHeight
  const corners: [number, number][] = [
    [x, y],
    [x + width, y],
    [x, y + height],
    [x + width, y + height],
  ]

  return (
    <g className={`measure-box measure-box--${variant}`}>
      <rect x={x} y={y} width={width} height={height} className="measure-box__rect" />
      {handles &&
        corners.map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r={HANDLE_RADIUS} className="measure-handle" />
            <circle cx={cx} cy={cy} r={HANDLE_HIT} className="measure-handle-hit" />
          </g>
        ))}
    </g>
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
