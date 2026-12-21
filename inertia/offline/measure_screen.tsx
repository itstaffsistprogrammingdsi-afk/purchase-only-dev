import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  HelpCircle,
  Move,
  Pencil,
  RotateCcw,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  boundingBoxMm,
  computeHomography,
  distanceMm,
  measureLineMm,
  referenceCorners,
  referenceCornersForQuad,
  referenceSideForLine,
  referenceSideForQuad,
  segmentLengthPx,
  type LineSegment,
  type Point,
  type ReferenceSide,
} from '@shared/measure/geometry'
import { itemDisplayName } from '@shared/item_variant'
import { detectCardQuad } from '@shared/measure/card_detection'
import { assessCardQuadPlacement, type PlacementCheck } from '@shared/measure/placement'
import { assessImageQuality, assessLineView, assessView } from '@shared/measure/quality'
import { shapeLabels, type ShapeKind, type ViewKind } from '@shared/measure/shapes'
import { cmToMm, formatCm } from '@shared/measure/units'
import {
  dimensionKindsForPhotoSide,
  dimensionLabel,
  kindsForShape,
  orderedPhotoSides,
  photoRequirementGroups,
  photoRequirementSatisfied,
  preciseDimensionValuesForSide,
  targetKey,
  targetLabel,
  type MeasureKind,
  type MeasureTargetKind,
} from '@shared/measure/workflow'
import MeasureGuide, { ShapePreview } from './measure_guide'
import {
  groupMeasurementSets,
  setActiveTargetKey,
  setValues,
  type MeasurementSet,
} from './measure_sets'
import { DOCUMENTATION_SIDE } from './photos'
import {
  getMeta,
  listMeasurementsForItem,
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
type Mode = 'line' | 'precise'
type Step = 'card' | 'object' | 'result'
type Kind = MeasureKind
type DragState =
  | { kind: 'box'; target: 'card' | 'object'; handle: Handle }
  | { kind: 'draw'; target: 'card' | 'object'; start: Point; current: Point }
  | { kind: 'corner'; index: number }
  | {
      kind: 'line'
      target: 'card' | 'object'
      mode: 'draw' | 'move-start' | 'move-end'
      anchor: Point
      start: Point
      current: Point
    }

type CardPreset = { id: string; name: string; widthMm: number; heightMm: number }

const CARD_PRESETS: CardPreset[] = [
  { id: 'ktp', name: 'KTP / kartu ATM', widthMm: 85.6, heightMm: 53.98 },
  { id: 'a4', name: 'Kertas A4', widthMm: 297, heightMm: 210 },
]

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']
const TARGETS: { id: MeasureTargetKind; label: string }[] = [
  { id: 'item', label: 'Barang' },
  { id: 'package', label: 'Kemasan' },
  { id: 'part', label: 'Bagian set' },
]
const VIEW_BOX_WIDTH = 1000
const HANDLE_RADIUS = 30
const HANDLE_HIT = 75
const MIN_DRAW_SIZE = 0.04
const MIN_LINE_UNITS = 24
const MAX_ZOOM = 4
const LOUPE_SIZE = 128

const sideLabels: Record<string, string> = {
  front: 'Depan',
  back: 'Belakang',
  left: 'Kiri',
  right: 'Kanan',
  top: 'Atas',
  bottom: 'Bawah',
}

const qualityLabels: Record<string, string> = {
  good: 'Baik',
  fair: 'Cukup',
  estimate: 'Estimasi',
  rejected: 'Perlu diulang',
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function pixelPoint(point: Point, height: number): Point {
  return { x: point.x * VIEW_BOX_WIDTH, y: point.y * height }
}

function pixelLine(line: LineSegment, height: number): LineSegment {
  return { start: pixelPoint(line.start, height), end: pixelPoint(line.end, height) }
}

function pixelBox(box: Box, height: number): Box {
  return {
    x: box.x * VIEW_BOX_WIDTH,
    y: box.y * height,
    width: box.width * VIEW_BOX_WIDTH,
    height: box.height * height,
  }
}

function boxCorners(box: Box): Point[] {
  return [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height },
  ]
}

function roundMmField(value: number) {
  return Math.round(value * 10) / 10
}

function measurementView(side: string): ViewKind {
  return side === 'left' || side === 'right' ? 'side' : 'front'
}

function photoTarget(photo: LocalPhoto) {
  const kind: MeasureTargetKind =
    photo.targetKind === 'package' || photo.targetKind === 'part' ? photo.targetKind : 'item'
  const name = kind === 'part' ? (photo.targetName ?? '').trim() || null : null
  return { kind, name, key: targetKey(kind, name) }
}

function boxFromPoints(start: Point, end: Point): Box {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}

function preciseKindValues(
  shape: ShapeKind,
  side: string,
  widthMm: number,
  heightMm: number
): Partial<Record<Kind, number>> {
  return preciseDimensionValuesForSide(shape, side, widthMm, heightMm)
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
  const [measurementRows, setMeasurementRows] = useState<LocalMeasurement[]>([])
  const [selectedPhotoId, setSelectedPhotoId] = useState('')
  const [targetKind, setTargetKind] = useState<MeasureTargetKind>('item')
  const [partName, setPartName] = useState('')
  const [shape, setShape] = useState<ShapeKind>('box')
  const [mode, setMode] = useState<Mode>('line')
  const [step, setStep] = useState<Step>('card')
  const [activeKind, setActiveKind] = useState<Kind>('length')
  const [cardId, setCardId] = useState('ktp')
  const [customWidth, setCustomWidth] = useState('10')
  const [customHeight, setCustomHeight] = useState('6')
  const [cardBox, setCardBox] = useState<Box | null>(null)
  const [objectBox, setObjectBox] = useState<Box | null>(null)
  const [corners, setCorners] = useState<Point[]>([])
  const [cardLine, setCardLine] = useState<LineSegment | null>(null)
  const [objectLine, setObjectLine] = useState<LineSegment | null>(null)
  const [referenceSide, setReferenceSide] = useState<'auto' | ReferenceSide>('auto')
  const [drag, setDrag] = useState<DragState | null>(null)
  const [zoom, setZoom] = useState(1)
  const [panMode, setPanMode] = useState(false)
  const [scrollMode, setScrollMode] = useState(false)
  const [editedFields, setEditedFields] = useState<Partial<Record<Kind, string>>>({})
  const [bitmapState, setBitmapState] = useState<{
    url: string
    image: HTMLImageElement
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideScreen, setGuideScreen] = useState(0)
  const [placementConfirmed, setPlacementConfirmed] = useState(false)
  const [placementPixels, setPlacementPixels] = useState<{
    data: Uint8ClampedArray
    width: number
    height: number
  } | null>(null)
  const [showHand, setShowHand] = useState(false)
  const [detectedCard, setDetectedCard] = useState<Point[] | null>(null)
  const [detectionStatus, setDetectionStatus] = useState<'idle' | 'detecting' | 'found' | 'failed'>(
    'idle'
  )
  const [detectionMessage, setDetectionMessage] = useState<string | null>(null)
  const [detectionRun, setDetectionRun] = useState(0)

  const viewportRef = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const initialScrollRef = useRef(false)
  const previousStep = useRef<Step>(step)
  const loupeRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const pointerScreen = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{
    distance: number
    zoom: number
    anchor: Point
  } | null>(null)
  const panRef = useRef<{
    pointerId: number
    clientX: number
    clientY: number
    scrollLeft: number
    scrollTop: number
  } | null>(null)
  const pendingScroll = useRef<{
    x: number
    y: number
    clientX: number
    clientY: number
  } | null>(null)
  const handTimer = useRef<number | null>(null)

  const currentKey = targetKey(targetKind, targetKind === 'part' ? partName : null)
  const currentLabel = targetLabel(targetKind, targetKind === 'part' ? partName : null)
  const relevantKinds = useMemo(() => kindsForShape(shape), [shape])

  const targetPhotos = useMemo(
    () =>
      photos.filter(
        (photo) => photo.side !== DOCUMENTATION_SIDE && photoTarget(photo).key === currentKey
      ),
    [photos, currentKey]
  )
  const orderedTargetPhotos = useMemo(() => {
    const order = orderedPhotoSides(shape)
    return [...targetPhotos].sort(
      (left, right) => order.indexOf(left.side) - order.indexOf(right.side)
    )
  }, [shape, targetPhotos])
  const selectedPhoto =
    orderedTargetPhotos.find((photo) => photo.id === selectedPhotoId) ??
    orderedTargetPhotos[0] ??
    null
  const selectedSide = selectedPhoto?.side ?? 'front'
  const storedView = measurementView(selectedSide)
  const sets = useMemo(() => groupMeasurementSets(measurementRows), [measurementRows])
  const currentSet = sets.find((set) => set.key === currentKey) ?? null

  const photosReady = useMemo(
    () =>
      photoRequirementSatisfied(
        shape,
        targetPhotos.map((photo) => photo.side)
      ),
    [shape, targetPhotos]
  )
  const photoRequirementText = useMemo(
    () =>
      photoRequirementGroups(shape)
        .map((group) => group.map((side) => sideLabels[side] ?? side).join(' / '))
        .join(' + '),
    [shape]
  )

  function changeDrag(next: DragState | null) {
    dragRef.current = next
    setDrag(next)
  }

  const selectedBlob = selectedPhoto?.blob ?? null
  // Blob URL hanya dibuat ulang saat blob foto benar-benar berganti.
  const photoUrl = useMemo(
    () => (selectedBlob ? URL.createObjectURL(selectedBlob) : ''),
    [selectedBlob]
  )

  const bitmap = bitmapState && bitmapState.url === photoUrl ? bitmapState.image : null

  const viewBoxHeight = useMemo(() => {
    if (!bitmap?.naturalWidth || !bitmap.naturalHeight) return VIEW_BOX_WIDTH * 0.7
    return (VIEW_BOX_WIDTH * bitmap.naturalHeight) / bitmap.naturalWidth
  }, [bitmap])

  const imageAspect = bitmap ? `${bitmap.naturalWidth} / ${bitmap.naturalHeight}` : '10 / 7'

  const card: CardPreset | null = useMemo(() => {
    if (cardId === 'custom') {
      const widthCm = Number(customWidth.replace(',', '.'))
      const heightCm = Number(customHeight.replace(',', '.'))
      if (!(widthCm > 0) || !(heightCm > 0)) return null
      return { id: 'custom', name: 'Kustom', widthMm: widthCm * 10, heightMm: heightCm * 10 }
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
    if (initialScrollRef.current || !bitmap) return
    initialScrollRef.current = true
    const frame = window.requestAnimationFrame(() => {
      viewportRef.current?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [bitmap])

  useEffect(() => {
    if (!bitmap?.naturalWidth || !bitmap?.naturalHeight) return
    let cancelled = false
    const startTimer = window.setTimeout(() => {
      if (cancelled) return
      try {
        const maxSide = 1000
        const scale = Math.min(1, maxSide / Math.max(bitmap.naturalWidth, bitmap.naturalHeight))
        const width = Math.max(24, Math.round(bitmap.naturalWidth * scale))
        const height = Math.max(24, Math.round(bitmap.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) return
        context.drawImage(bitmap, 0, 0, width, height)
        const pixels = context.getImageData(0, 0, width, height)
        setPlacementPixels({ data: pixels.data, width, height })
      } catch {
        setPlacementPixels(null)
      }
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(startTimer)
    }
  }, [bitmap])

  useLayoutEffect(() => {
    const target = pendingScroll.current
    const viewport = viewportRef.current
    if (!target || !viewport) return
    pendingScroll.current = null
    const rect = viewport.getBoundingClientRect()
    viewport.scrollLeft = Math.max(
      0,
      target.x * viewport.scrollWidth - (target.clientX - rect.left)
    )
    viewport.scrollTop = Math.max(0, target.y * viewport.scrollHeight - (target.clientY - rect.top))
  }, [zoom])

  useEffect(() => {
    if (mode !== 'line' || !bitmap || !selectedPhoto || !card) return
    let cancelled = false
    let runTimer: number | undefined
    const startTimer = window.setTimeout(() => {
      if (cancelled) return
      if (cardId === 'custom') {
        setDetectedCard(null)
        setDetectionStatus('failed')
        setDetectionMessage(
          'Kartu kustom ditandai manual. Tarik garis kartu dan garis barang, atau pakai mode presisi.'
        )
        return
      }
      setDetectionStatus('detecting')
      setDetectionMessage(null)
      runTimer = window.setTimeout(() => {
        if (cancelled) return
        try {
          const maxSide = 1000
          const scale = Math.min(1, maxSide / Math.max(bitmap.naturalWidth, bitmap.naturalHeight))
          const width = Math.max(24, Math.round(bitmap.naturalWidth * scale))
          const height = Math.max(24, Math.round(bitmap.naturalHeight * scale))
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const context = canvas.getContext('2d', { willReadFrequently: true })
          if (!context) throw new Error('Canvas tidak tersedia')
          context.drawImage(bitmap, 0, 0, width, height)
          const pixels = context.getImageData(0, 0, width, height)
          const imageQuality = assessImageQuality({
            data: pixels.data,
            width,
            height,
            channels: 4,
          })
          if (imageQuality.quality === 'rejected') {
            if (cancelled) return
            setDetectedCard(null)
            setDetectionStatus('failed')
            setDetectionMessage(
              `Foto belum bisa dideteksi otomatis: ${imageQuality.reasons.join(' ')} Pilih foto lain yang lebih tajam bila ada, ambil foto ulang, atau tarik garis kartu manual.`
            )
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
            setDetectedCard(result.corners)
            setCorners(result.corners)
            setCardLine(null)
            setObjectLine(null)
            setReferenceSide('auto')
            setScrollMode(false)
            setStep('object')
            setDetectionStatus('found')
            setDetectionMessage(
              `Kartu terdeteksi otomatis (${Math.round(result.confidence * 100)}% yakin). Periksa atau geser sudut kartu, lalu gambar garis barang.`
            )
          } else {
            setDetectedCard(null)
            setDetectionStatus('failed')
            setDetectionMessage(
              'Kartu tidak terdeteksi otomatis dengan cukup yakin. Tarik garis kartu manual (bisa di-zoom) atau pakai mode presisi.'
            )
          }
        } catch {
          if (cancelled) return
          setDetectedCard(null)
          setDetectionStatus('failed')
          setDetectionMessage('Deteksi kartu gagal di perangkat ini. Gunakan garis kartu manual.')
        }
      }, 50)
    }, 0)
    return () => {
      cancelled = true
      window.clearTimeout(startTimer)
      if (runTimer !== undefined) window.clearTimeout(runTimer)
    }
  }, [mode, bitmap, selectedPhoto, card, cardId, detectionRun])

  useEffect(() => {
    let active = true
    Promise.all([
      listPhotos(item.id),
      listMeasurementsForItem(item.id),
      getMeta<ShapeKind>(`measureShape:${item.id}`),
    ])
      .then(([photoRows, measurementList, savedShape]) => {
        if (!active) return
        setPhotos(photoRows)
        setMeasurementRows(measurementList)
        if (savedShape && SHAPES.includes(savedShape)) {
          setShape(savedShape)
          const nextKinds = kindsForShape(savedShape)
          setActiveKind((current) => (nextKinds.includes(current) ? current : nextKinds[0]))
        }
      })
      .catch(() => setMessage('Foto atau hasil ukur barang tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [item.id])

  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    if (step === 'result') {
      const frame = window.requestAnimationFrame(() => {
        resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      })
      return () => window.cancelAnimationFrame(frame)
    }
    return undefined
  }, [step])

  useEffect(() => {
    return () => {
      if (handTimer.current) window.clearTimeout(handTimer.current)
    }
  }, [])

  async function refreshMeasurements() {
    setMeasurementRows(await listMeasurementsForItem(item.id))
  }

  const lineAssessment = useMemo(() => {
    if (mode !== 'line' || !cardLine || !objectLine) return null
    return assessLineView({
      cardLine: pixelLine(cardLine, viewBoxHeight),
      objectLine: pixelLine(objectLine, viewBoxHeight),
      imageSize: { w: VIEW_BOX_WIDTH, h: viewBoxHeight },
    })
  }, [mode, cardLine, objectLine, viewBoxHeight])

  const effectiveReferenceSide: ReferenceSide | null =
    referenceSide !== 'auto'
      ? referenceSide
      : cardLine
        ? referenceSideForLine(pixelLine(cardLine, viewBoxHeight))
        : null

  const lineGeometry = useMemo(() => {
    if (mode !== 'line' || !card || !cardLine || !objectLine || !effectiveReferenceSide) {
      return null
    }
    return measureLineMm({
      cardLine: pixelLine(cardLine, viewBoxHeight),
      objectLine: pixelLine(objectLine, viewBoxHeight),
      card,
      referenceSide: effectiveReferenceSide,
    })
  }, [mode, card, cardLine, objectLine, effectiveReferenceSide, viewBoxHeight])

  const detectedReferenceSideAuto = useMemo<ReferenceSide | null>(() => {
    if (!detectedCard || detectedCard.length !== 4) return null
    return referenceSideForQuad(detectedCard.map((point) => pixelPoint(point, viewBoxHeight)))
  }, [detectedCard, viewBoxHeight])

  // Untuk kartu terdeteksi, sisi acuan selalu dihitung otomatis dari geometri
  // quad. Pilihan manual hanya berlaku untuk garis kartu manual.
  const effectiveDetectedSide: ReferenceSide | null = detectedReferenceSideAuto

  const detectedQuadPx = useMemo(
    () =>
      detectedCard && detectedCard.length === 4
        ? detectedCard.map((point) => pixelPoint(point, viewBoxHeight))
        : null,
    [detectedCard, viewBoxHeight]
  )

  const detectedHomography = useMemo(() => {
    if (mode !== 'line' || !detectedQuadPx || !card || !effectiveDetectedSide) return null
    const longSide = Math.max(card.widthMm, card.heightMm)
    const shortSide = Math.min(card.widthMm, card.heightMm)
    const reference =
      effectiveDetectedSide === 'long'
        ? referenceCorners(longSide, shortSide)
        : referenceCorners(shortSide, longSide)
    return computeHomography(detectedQuadPx, reference)
  }, [mode, detectedQuadPx, card, effectiveDetectedSide])

  const detectedGeometry = useMemo(() => {
    if (mode !== 'line' || !detectedHomography || !objectLine) return null
    try {
      const lengthMm = distanceMm(
        detectedHomography,
        pixelPoint(objectLine.start, viewBoxHeight),
        pixelPoint(objectLine.end, viewBoxHeight)
      )
      if (!Number.isFinite(lengthMm) || lengthMm <= 0) return null
      return { lengthMm }
    } catch {
      return null
    }
  }, [mode, detectedHomography, objectLine, viewBoxHeight])

  const longCardMm = card ? Math.max(card.widthMm, card.heightMm) : 0
  const shortCardMm = card ? Math.min(card.widthMm, card.heightMm) : 0
  const cardCmLabel = (valueMm: number) => formatCm(valueMm).replace('.', ',')

  const preciseAssessment = useMemo(() => {
    if (mode === 'line' || corners.length !== 4) return null
    return assessView({
      referencePx: corners.map((point) => pixelPoint(point, viewBoxHeight)),
      imageSize: { w: VIEW_BOX_WIDTH, h: viewBoxHeight },
    })
  }, [mode, corners, viewBoxHeight])

  const preciseSize = useMemo(() => {
    if (mode !== 'precise' || step === 'card' || !card || corners.length !== 4 || !objectBox) {
      return null
    }
    const quadPx = corners.map((point) => pixelPoint(point, viewBoxHeight))
    const homography = computeHomography(
      quadPx,
      referenceCornersForQuad(quadPx, { widthMm: card.widthMm, heightMm: card.heightMm })
    )
    if (!homography) return { error: 'Sudut kartu tidak membentuk bidang valid.' }
    const size = boundingBoxMm(homography, boxCorners(pixelBox(objectBox, viewBoxHeight)))
    if (!(size.widthMm > 0) || !(size.heightMm > 0)) {
      return { error: 'Kotak barang belum valid.' }
    }
    if (size.widthMm > 5000 || size.heightMm > 5000) {
      return { error: 'Ukuran melebihi 500 cm.' }
    }
    return { widthMm: size.widthMm, heightMm: size.heightMm }
  }, [mode, step, card, corners, objectBox, viewBoxHeight])

  const assessment = mode === 'line' ? lineAssessment : preciseAssessment

  function setValue(kind: Kind): number | null {
    const row = currentSet?.measurements[kind]
    if (!row) return null
    const value = row.correctedMm ?? row.measuredMm
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
    return value
  }

  function inputValue(kind: Kind): string {
    const edited = editedFields[kind]
    if (edited !== undefined) return edited
    const value = setValue(kind)
    return value === null ? '' : formatCm(value)
  }

  const cbmPreview = useMemo(() => {
    const parsed = (kind: Kind) => {
      const raw = editedFields[kind]
      if (raw !== undefined) {
        const value = Number(raw.replace(',', '.'))
        return Number.isFinite(value) && value > 0 ? cmToMm(value) : 0
      }
      return setValue(kind) ?? 0
    }
    const existing = (value: number | null) => value ?? 0
    const length = parsed('length') || existing(item.lengthMm)
    const width = parsed('width') || existing(item.widthMm)
    const height = parsed('height') || existing(item.heightMm)
    const diameter = parsed('diameter') || existing(item.diameterMm)

    if (shape === 'cylinder') {
      return diameter && height ? (diameter * diameter * height) / 1_000_000_000 : null
    }
    if (shape === 'sphere') {
      return diameter ? diameter ** 3 / 1_000_000_000 : null
    }
    return length && width && height ? (length * width * height) / 1_000_000_000 : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editedFields, shape, currentSet, item.lengthMm, item.widthMm, item.heightMm, item.diameterMm])

  const scrollLocked = scrollMode || step === 'result'
  const hint =
    step === 'result'
      ? 'Periksa hasil, edit bila perlu, lalu terapkan'
      : scrollMode
        ? 'Mode gulir: geser layar tanpa menarik garis. Tekan Gambar untuk menggambar lagi.'
        : mode === 'precise'
          ? step === 'card'
            ? 'Tandai 4 sudut kartu: kiri-atas, lalu searah jarum jam'
            : 'Gambar kotak mengelilingi bagian barang yang diukur'
          : step === 'card'
            ? 'Tarik garis pada sisi kartu, lalu pilih sisi panjang atau pendek di bawah'
            : `Tarik garis dari ujung ke ujung ${dimensionLabel(activeKind)} pada ${currentLabel.toLowerCase()} (foto ${sideLabels[selectedSide] ?? selectedSide})`

  function rememberHand() {
    if (handTimer.current) return
    setShowHand(true)
    handTimer.current = window.setTimeout(() => {
      setShowHand(false)
      handTimer.current = null
    }, 1800)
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

  function activeBox(): { target: 'card' | 'object'; box: Box | null } | null {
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

  function scrollToAnchor(anchor: Point, clientX: number, clientY: number) {
    const viewport = viewportRef.current
    if (!viewport) return
    const rect = viewport.getBoundingClientRect()
    viewport.scrollLeft = Math.max(0, anchor.x * viewport.scrollWidth - (clientX - rect.left))
    viewport.scrollTop = Math.max(0, anchor.y * viewport.scrollHeight - (clientY - rect.top))
  }

  function setZoomAroundCenter(nextZoom: number) {
    const clamped = Number(clamp(nextZoom, 1, MAX_ZOOM).toFixed(2))
    if (clamped === zoom) return
    if (clamped <= 1) setPanMode(false)
    const viewport = viewportRef.current
    if (viewport && viewport.scrollWidth > 0 && viewport.scrollHeight > 0) {
      const rect = viewport.getBoundingClientRect()
      const clientX = rect.left + viewport.clientWidth / 2
      const clientY = rect.top + viewport.clientHeight / 2
      pendingScroll.current = {
        x: (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth,
        y: (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight,
        clientX,
        clientY,
      }
    }
    setZoom(clamped)
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (scrollMode || step === 'result') return
    const point = normalizedPoint(event)
    if (!point) return

    pointers.current.set(event.pointerId, point)
    pointerScreen.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      const ids = [...pointers.current.keys()]
      const first = pointerScreen.current.get(ids[0])
      const second = pointerScreen.current.get(ids[1])
      if (first && second) {
        const distance = Math.hypot(first.x - second.x, first.y - second.y)
        if (distance > 0) {
          const viewport = viewportRef.current
          const midX = (first.x + second.x) / 2
          const midY = (first.y + second.y) / 2
          let anchor: Point = { x: 0.5, y: 0.5 }
          if (viewport && viewport.scrollWidth > 0 && viewport.scrollHeight > 0) {
            const rect = viewport.getBoundingClientRect()
            anchor = {
              x: clamp((midX - rect.left + viewport.scrollLeft) / viewport.scrollWidth, 0, 1),
              y: clamp((midY - rect.top + viewport.scrollTop) / viewport.scrollHeight, 0, 1),
            }
          }
          pinch.current = { distance, zoom, anchor }
          panRef.current = null
          changeDrag(null)
        }
      }
      return
    }

    if (panMode && zoom > 1 && pointers.current.size === 1) {
      const viewport = viewportRef.current
      if (viewport) {
        panRef.current = {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          scrollLeft: viewport.scrollLeft,
          scrollTop: viewport.scrollTop,
        }
        return
      }
    }

    if (mode === 'line' && step === 'object' && detectedCard && corners.length === 4) {
      const index = corners.findIndex((corner) => distanceUnits(corner, point) <= HANDLE_HIT)
      if (index >= 0) {
        changeDrag({ kind: 'corner', index })
        rememberHand()
        return
      }
    }

    if (mode === 'line') {
      const target = step === 'card' ? 'card' : step === 'object' ? 'object' : null
      if (!target) return
      if (target === 'object' && cardLine) {
        if (distanceUnits(cardLine.start, point) <= HANDLE_HIT) {
          changeDrag({
            kind: 'line',
            target: 'card',
            mode: 'move-start',
            anchor: cardLine.end,
            start: cardLine.start,
            current: point,
          })
          rememberHand()
          return
        }
        if (distanceUnits(cardLine.end, point) <= HANDLE_HIT) {
          changeDrag({
            kind: 'line',
            target: 'card',
            mode: 'move-end',
            anchor: cardLine.start,
            start: cardLine.start,
            current: point,
          })
          rememberHand()
          return
        }
      }
      const current = target === 'card' ? cardLine : objectLine
      if (current) {
        if (distanceUnits(current.start, point) <= HANDLE_HIT) {
          changeDrag({
            kind: 'line',
            target,
            mode: 'move-start',
            anchor: current.end,
            start: current.start,
            current: point,
          })
          rememberHand()
          return
        }
        if (distanceUnits(current.end, point) <= HANDLE_HIT) {
          changeDrag({
            kind: 'line',
            target,
            mode: 'move-end',
            anchor: current.start,
            start: current.start,
            current: point,
          })
          rememberHand()
          return
        }
      }
      changeDrag({
        kind: 'line',
        target,
        mode: 'draw',
        anchor: point,
        start: point,
        current: point,
      })
      rememberHand()
      return
    }

    if (step === 'card') {
      const index = corners.findIndex((corner) => distanceUnits(corner, point) <= HANDLE_HIT)
      if (index >= 0) {
        changeDrag({ kind: 'corner', index })
        rememberHand()
        return
      }
      if (corners.length < 4) {
        setCorners((currentCorners) => [...currentCorners, point])
        rememberHand()
      }
      return
    }

    const active = activeBox()
    if (!active) return
    if (active.box) {
      const handle = handleAt(active.box, point)
      if (handle) {
        changeDrag({ kind: 'box', target: active.target, handle })
        rememberHand()
        return
      }
    }
    changeDrag({ kind: 'draw', target: active.target, start: point, current: point })
    rememberHand()
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const point = normalizedPoint(event)
    if (!point) return
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, point)
    if (pointerScreen.current.has(event.pointerId)) {
      pointerScreen.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }

    if (pointers.current.size === 2 && pinch.current) {
      const ids = [...pointers.current.keys()]
      const first = pointerScreen.current.get(ids[0])
      const second = pointerScreen.current.get(ids[1])
      if (first && second) {
        const distance = Math.hypot(first.x - second.x, first.y - second.y)
        if (distance > 0) {
          const midX = (first.x + second.x) / 2
          const midY = (first.y + second.y) / 2
          const next = Number(
            clamp(pinch.current.zoom * (distance / pinch.current.distance), 1, MAX_ZOOM).toFixed(2)
          )
          if (next !== zoom) {
            if (next <= 1) setPanMode(false)
            pendingScroll.current = {
              x: pinch.current.anchor.x,
              y: pinch.current.anchor.y,
              clientX: midX,
              clientY: midY,
            }
            setZoom(next)
          } else {
            scrollToAnchor(pinch.current.anchor, midX, midY)
          }
        }
      }
      return
    }

    if (panRef.current && panRef.current.pointerId === event.pointerId) {
      const viewport = viewportRef.current
      if (viewport) {
        viewport.scrollLeft = panRef.current.scrollLeft - (event.clientX - panRef.current.clientX)
        viewport.scrollTop = panRef.current.scrollTop - (event.clientY - panRef.current.clientY)
      }
      return
    }

    const current = dragRef.current
    if (!current) return

    if (current.kind === 'line' || current.kind === 'draw') {
      changeDrag({ ...current, current: point })
      return
    }

    if (current.kind === 'corner') {
      const updateCorners = (currentCorners: Point[]) =>
        currentCorners.map((corner, index) =>
          index === current.index ? { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) } : corner
        )
      setCorners(updateCorners)
      if (mode === 'line') {
        setDetectedCard((currentCorners) =>
          currentCorners ? updateCorners(currentCorners) : currentCorners
        )
      }
      return
    }

    if (current.target === 'card') {
      setCardBox((box) => (box ? resizeBox(box, current.handle, point) : box))
    } else {
      setObjectBox((box) => (box ? resizeBox(box, current.handle, point) : box))
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId)
    pointerScreen.current.delete(event.pointerId)
    if (panRef.current?.pointerId === event.pointerId) panRef.current = null
    if (pointers.current.size < 2) pinch.current = null
    const current = dragRef.current

    if (current?.kind === 'line') {
      const segment: LineSegment =
        current.mode === 'draw'
          ? { start: current.start, end: current.current }
          : current.mode === 'move-start'
            ? { start: current.current, end: current.anchor }
            : { start: current.anchor, end: current.current }
      if (distanceUnits(segment.start, segment.end) >= MIN_LINE_UNITS) {
        if (current.target === 'card') {
          setCardLine(segment)
          if (mode === 'line' && step === 'card') {
            const longEnough =
              segmentLengthPx(pixelLine(segment, viewBoxHeight)) / VIEW_BOX_WIDTH >= 0.08
            if (longEnough) {
              // Garis kartu selesai: langsung lanjut ke garis barang tanpa klik.
              setStep('object')
              setMessage(null)
            } else {
              setMessage('Garis kartu terlalu pendek. Tarik sepanjang sisi kartu.')
            }
          }
        } else {
          setObjectLine(segment)
          if (mode === 'line' && step === 'object') {
            // Setelah garis barang selesai, aktifkan mode gulir agar pengguna
            // bisa menggeser layar tanpa tidak sengaja menarik garis baru.
            setScrollMode(true)
          }
        }
      }
    } else if (current?.kind === 'draw') {
      const box = boxFromPoints(current.start, current.current)
      if (box.width >= MIN_DRAW_SIZE && box.height >= MIN_DRAW_SIZE) {
        setObjectBox(box)
      }
    }
    changeDrag(null)
  }

  useEffect(() => {
    if (!drag || !bitmap || !loupeRef.current) return
    if (drag.kind === 'box' && drag.handle === 'move') return

    let center: Point | null = null
    if (drag.kind === 'corner') {
      center = corners[drag.index] ?? null
    } else if (drag.kind === 'draw' || drag.kind === 'line') {
      center = drag.current
    } else if (drag.kind === 'box') {
      const box = drag.target === 'card' ? cardBox : objectBox
      if (!box) return
      center =
        drag.handle === 'tl'
          ? { x: box.x, y: box.y }
          : drag.handle === 'tr'
            ? { x: box.x + box.width, y: box.y }
            : drag.handle === 'bl'
              ? { x: box.x, y: box.y + box.height }
              : { x: box.x + box.width, y: box.y + box.height }
    }
    if (!center) return

    const canvas = loupeRef.current
    const size = LOUPE_SIZE
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) return

    const viewport = viewportRef.current
    const viewWidth = Math.max(1, viewport?.clientWidth || 360)
    const fraction = Math.min(0.35, Math.max(0.015, size / (2.4 * viewWidth * zoom)))
    const sourceWidth = bitmap.naturalWidth * fraction
    const sourceHeight = bitmap.naturalHeight * fraction
    const sourceX = center.x * bitmap.naturalWidth - sourceWidth / 2
    const sourceY = center.y * bitmap.naturalHeight - sourceHeight / 2

    context.fillStyle = '#14110f'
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
  }, [drag, bitmap, cardBox, objectBox, corners, zoom])

  function resetDrawing() {
    setCardBox(null)
    setObjectBox(null)
    setCorners([])
    setCardLine(null)
    setObjectLine(null)
    setDetectedCard(null)
    setDetectionStatus('idle')
    setDetectionMessage(null)
    setDetectionRun((value) => value + 1)
    setReferenceSide('auto')
    setEditedFields({})
    setPlacementConfirmed(false)
    setScrollMode(false)
    setZoom(1)
    setPanMode(false)
    panRef.current = null
    pinch.current = null
    pendingScroll.current = null
    const viewport = viewportRef.current
    if (viewport) {
      viewport.scrollLeft = 0
      viewport.scrollTop = 0
    }
    changeDrag(null)
    setMessage(null)
  }

  function discardDetectedCard() {
    setDetectedCard(null)
    setCorners([])
    setCardLine(null)
    setObjectLine(null)
    setStep('card')
    setPlacementConfirmed(false)
    setReferenceSide('auto')
    setScrollMode(false)
    setDetectionStatus('idle')
    setDetectionMessage(
      'Mode garis kartu manual. Tarik garis pada sisi kartu (bisa di-zoom), pilih sisi panjang atau pendek, lalu garis pada barang.'
    )
    changeDrag(null)
    setMessage(null)
  }

  function switchMode(next: Mode) {
    setMode(next)
    setStep('card')
    resetDrawing()
  }

  function switchTarget(next: MeasureTargetKind) {
    setTargetKind(next)
    setSelectedPhotoId('')
    setStep('card')
    resetDrawing()
  }

  function switchPhoto(photo: LocalPhoto) {
    setSelectedPhotoId(photo.id)
    setStep('card')
    resetDrawing()
  }

  function photoSupportsKind(photo: LocalPhoto, kind: Kind) {
    return dimensionKindsForPhotoSide(shape, photo.side).includes(kind)
  }

  function scrollToViewport() {
    window.requestAnimationFrame(() => {
      viewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }

  function startMeasureKind(kind: Kind) {
    setActiveKind(kind)
    setScrollMode(false)
    setMessage(null)
    const supportedPhoto = orderedTargetPhotos.find((photo) => photoSupportsKind(photo, kind))
    const currentSupports = selectedPhoto ? photoSupportsKind(selectedPhoto, kind) : false
    if (
      !currentSupports &&
      supportedPhoto &&
      selectedPhoto &&
      supportedPhoto.id !== selectedPhoto.id
    ) {
      setSelectedPhotoId(supportedPhoto.id)
      setStep('card')
      setDetectedCard(null)
      setCorners([])
      setCardLine(null)
      setObjectLine(null)
      setDetectionStatus('idle')
      setDetectionMessage(null)
      setPlacementConfirmed(false)
      setReferenceSide('auto')
      setZoom(1)
      setPanMode(false)
      panRef.current = null
      pinch.current = null
      pendingScroll.current = null
      const viewport = viewportRef.current
      if (viewport) {
        viewport.scrollLeft = 0
        viewport.scrollTop = 0
      }
      changeDrag(null)
      scrollToViewport()
      return
    }
    if (mode === 'line' && detectedCard) {
      setObjectLine(null)
      setStep('object')
      changeDrag(null)
      scrollToViewport()
      return
    }
    setStep('card')
    setCardLine(null)
    setObjectLine(null)
    changeDrag(null)
    scrollToViewport()
  }

  function selectKind(kind: Kind) {
    startMeasureKind(kind)
  }

  function retakeDimension() {
    setScrollMode(false)
    if (mode === 'line' && detectedCard) {
      setObjectLine(null)
      setStep('object')
      changeDrag(null)
      setMessage(null)
      return
    }
    setStep('card')
    setCardLine(null)
    setObjectLine(null)
    changeDrag(null)
    setMessage(null)
  }

  function cardReady() {
    if (mode === 'line') {
      if (!cardLine) return false
      return segmentLengthPx(pixelLine(cardLine, viewBoxHeight)) / VIEW_BOX_WIDTH >= 0.08
    }
    if (!preciseAssessment) return false
    return preciseAssessment.quality !== 'rejected'
  }

  function placementErrorMessage() {
    const blocking = placementChecks.find((check) => check.status === 'fail')
    if (blocking) {
      return `${blocking.label}: ${blocking.detail ?? 'Perbaiki posisi kartu terlebih dahulu.'}`
    }
    if (!placementConfirmed) {
      return 'Centang konfirmasi "Kartu sejajar & sama jauh dari kamera" terlebih dahulu.'
    }
    return null
  }

  function toggleScrollMode() {
    pointers.current.clear()
    pointerScreen.current.clear()
    pinch.current = null
    panRef.current = null
    changeDrag(null)
    setPanMode(false)
    setScrollMode((current) => !current)
  }

  async function nextStep() {
    if (step === 'card') {
      if (mode === 'line') {
        if (!cardLine || !cardReady()) {
          setMessage('Tarik garis acuan pada kartu, cukup panjang dan sejajar sisi kartu.')
          return
        }
      } else if (corners.length !== 4) {
        setMessage('Tandai empat sudut kartu terlebih dahulu.')
        return
      }
      const placementError = placementErrorMessage()
      if (placementError) {
        setMessage(placementError)
        return
      }
      setStep('object')
      setMessage(null)
      return
    }

    await openResult()
  }

  async function openResult() {
    if (!selectedPhoto || !card) {
      setMessage('Pilih foto yang memiliki kartu acuan terlebih dahulu.')
      return
    }

    if (mode === 'line') {
      const usingDetected = Boolean(detectedCard && corners.length === 4)
      if (!objectLine) {
        setMessage('Gambar garis pada barang terlebih dahulu.')
        return
      }
      const placementError = placementErrorMessage()
      if (placementError) {
        setMessage(placementError)
        return
      }
      let lengthMm: number | null = null
      let quality: LocalMeasurement['quality'] = 'estimate'
      let rowPoints: LocalMeasurement['points']
      if (usingDetected) {
        if (!detectedGeometry || !effectiveDetectedSide) {
          setMessage(
            'Sudut kartu terdeteksi belum valid. Geser sudut atau pakai garis kartu manual.'
          )
          return
        }
        if (detectedGeometry.lengthMm > 5000) {
          setMessage('Ukuran melebihi 500 cm.')
          return
        }
        lengthMm = detectedGeometry.lengthMm
        rowPoints = {
          corners: corners.map((point) => ({ x: point.x, y: point.y })),
          cardStart: corners[0],
          cardEnd: corners[1],
          start: objectLine.start,
          end: objectLine.end,
          targetKind,
          targetName: targetKind === 'part' ? partName.trim() || null : null,
          referenceSide: effectiveDetectedSide,
        }
      } else {
        if (!cardLine) {
          setMessage('Tarik garis pada kartu lalu garis pada barang.')
          return
        }
        if (!lineGeometry || !lineAssessment || lineAssessment.quality === 'rejected') {
          setMessage(
            lineAssessment?.reasons[0] || 'Garis belum valid. Periksa garis kartu dan garis barang.'
          )
          return
        }
        if (lineGeometry.lengthMm > 5000) {
          setMessage('Ukuran melebihi 500 cm.')
          return
        }
        lengthMm = lineGeometry.lengthMm
        quality = lineAssessment.quality
        rowPoints = {
          cardStart: cardLine.start,
          cardEnd: cardLine.end,
          start: objectLine.start,
          end: objectLine.end,
          targetKind,
          targetName: targetKind === 'part' ? partName.trim() || null : null,
          referenceSide: lineGeometry.referenceSide,
        }
      }
      if (lengthMm === null) return

      const row: LocalMeasurement = {
        id: crypto.randomUUID(),
        ownerId: visit.ownerId,
        itemId: item.id,
        photoId: selectedPhoto.id,
        kind: activeKind,
        label: `${shapeLabels[shape]} · ${currentLabel} · ${sideLabels[selectedSide] ?? selectedSide}`,
        mode: 'line',
        shape,
        view: storedView,
        cardBox: null,
        objectBox: null,
        points: rowPoints,
        reference: { name: card.name, widthMm: card.widthMm, heightMm: card.heightMm },
        measuredMm: roundMmField(lengthMm),
        correctedMm: null,
        quality,
        method: 'photo_manual',
        photoSha256: selectedPhoto.sha256,
        stale: false,
        version: 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        conflictServer: null,
        // eslint-disable-next-line react-hooks/purity -- timestamp dibuat saat aksi simpan dijalankan
        updatedAt: Date.now(),
      }

      setSaving(true)
      setMessage(null)
      try {
        await saveMeasurement(row)
        await refreshMeasurements()
        setEditedFields((current) => {
          const next = { ...current }
          delete next[activeKind]
          return next
        })
        setStep('result')
      } catch {
        setMessage('Ukuran gagal disimpan. Coba lagi.')
      } finally {
        setSaving(false)
      }
      return
    }

    if (corners.length !== 4) {
      setMessage('Tandai empat sudut kartu terlebih dahulu.')
      return
    }
    if (!preciseAssessment || preciseAssessment.quality === 'rejected') {
      setMessage(preciseAssessment?.reasons[0] || 'Sudut kartu belum lolos pemeriksaan.')
      return
    }
    if (!preciseSize || 'error' in preciseSize) {
      setMessage(
        preciseSize && typeof preciseSize.error === 'string'
          ? preciseSize.error
          : 'Kotak barang belum valid.'
      )
      return
    }
    const placementError = placementErrorMessage()
    if (placementError) {
      setMessage(placementError)
      return
    }

    const values = preciseKindValues(shape, selectedSide, preciseSize.widthMm, preciseSize.heightMm)
    const rows: LocalMeasurement[] = Object.entries(values)
      .filter((entry): entry is [Kind, number] => Number.isFinite(entry[1]) && entry[1] > 0)
      .map(([kind, value]) => ({
        id: crypto.randomUUID(),
        ownerId: visit.ownerId,
        itemId: item.id,
        photoId: selectedPhoto.id,
        kind,
        label: `${shapeLabels[shape]} · ${currentLabel} · ${sideLabels[selectedSide] ?? selectedSide}`,
        mode: 'precise',
        shape,
        view: storedView,
        cardBox: null,
        objectBox,
        points: {
          corners,
          start: { x: objectBox!.x, y: objectBox!.y },
          end: { x: objectBox!.x + objectBox!.width, y: objectBox!.y + objectBox!.height },
          targetKind,
          targetName: targetKind === 'part' ? partName.trim() || null : null,
        },
        reference: { name: card.name, widthMm: card.widthMm, heightMm: card.heightMm },
        measuredMm: roundMmField(value),
        correctedMm: null,
        quality: preciseAssessment.quality,
        method: 'photo_manual',
        photoSha256: selectedPhoto.sha256,
        stale: false,
        version: 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        conflictServer: null,
        updatedAt: Date.now(),
      }))

    if (rows.length === 0) {
      setMessage('Tidak ada dimensi yang bisa dihitung dari kotak ini.')
      return
    }

    setSaving(true)
    setMessage(null)
    try {
      for (const row of rows) await saveMeasurement(row)
      await refreshMeasurements()
      setEditedFields((current) => {
        const next = { ...current }
        for (const row of rows) delete next[row.kind as Kind]
        return next
      })
      setStep('result')
    } catch {
      setMessage('Ukuran gagal disimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  async function applyCurrentSet() {
    if (!photosReady) {
      setMessage(
        `Foto ${currentLabel} belum lengkap untuk bentuk ini: butuh ${photoRequirementText}.`
      )
      return
    }

    const patch: MeasureApplyPatch = {}
    for (const kind of relevantKinds) {
      const raw = inputValue(kind).trim()
      if (!raw) continue
      const parsed = Number(raw.replace(',', '.'))
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 500) {
        setMessage(`Isi ${dimensionLabel(kind).toLowerCase()} antara 0 dan 500 cm.`)
        return
      }
      patch[`${kind}Mm`] = cmToMm(parsed)
    }

    if (Object.keys(patch).length === 0) {
      setMessage('Isi minimal satu dimensi sebelum diterapkan.')
      return
    }

    setSaving(true)
    setMessage(null)
    try {
      await setActiveTargetKey(item.id, currentKey)
      await onApply(patch)
      setNotice('Dimensi dari foto diterapkan. Angka bisa dikoreksi manual bila perlu.')
      onClose()
    } catch {
      setMessage('Ukuran gagal disimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  async function applySavedSet(set: MeasurementSet) {
    const values = setValues(set)
    const patch: MeasureApplyPatch = {}
    for (const kind of Object.keys(values) as Kind[]) {
      patch[`${kind}Mm`] = roundMmField(values[kind]!)
    }
    if (Object.keys(patch).length === 0) {
      setMessage('Set ini belum memiliki angka ukuran.')
      return
    }

    setSaving(true)
    setMessage(null)
    try {
      await setActiveTargetKey(item.id, set.key)
      await onApply(patch)
      setNotice(`Ukuran ${set.target.label} diterapkan ke barang.`)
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
    window.requestAnimationFrame(() => {
      viewportRef.current?.scrollIntoView({ block: 'start' })
    })
  }

  function lineDraft(): LineSegment | null {
    if (drag?.kind !== 'line') return null
    if (drag.mode === 'draw') return { start: drag.start, end: drag.current }
    if (drag.mode === 'move-start') return { start: drag.current, end: drag.anchor }
    return { start: drag.anchor, end: drag.current }
  }

  const draftBox = drag?.kind === 'draw' ? boxFromPoints(drag.start, drag.current) : null
  const draftLine = lineDraft()
  const hasTargetPhotos = targetPhotos.length > 0
  const usingDetectedCard = Boolean(
    mode === 'line' && detectedCard && detectedCard.length === 4 && corners.length === 4
  )
  const shownReferenceSide = usingDetectedCard ? effectiveDetectedSide : effectiveReferenceSide
  const placementChecks: PlacementCheck[] = []
  const cardAspect = card ? card.widthMm / card.heightMm : 85.6 / 53.98
  const placementImageSize = placementPixels
    ? { width: placementPixels.width, height: placementPixels.height }
    : {
        width: bitmap?.naturalWidth ?? 1000,
        height: bitmap?.naturalHeight ?? 1000,
      }
  if (usingDetectedCard) {
    const quadAssessment = assessCardQuadPlacement({
      corners,
      cardAspect,
      imageSize: placementImageSize,
      pixels: placementPixels,
    })
    placementChecks.push(...quadAssessment.checks)
    if (objectLine) {
      const quad = corners.map((point) => pixelPoint(point, viewBoxHeight))
      const longestSide = Math.max(
        ...quad.map((point, index) => segmentLengthPx({ start: point, end: quad[(index + 1) % 4] }))
      )
      const objectLength = segmentLengthPx(pixelLine(objectLine, viewBoxHeight))
      if (longestSide > 0 && objectLength > longestSide * 2.6) {
        placementChecks.push({
          id: 'distance',
          status: 'warn',
          label: 'Garis ukur dekat dengan kartu',
          detail:
            'Garis barang jauh lebih panjang daripada kartu. Pastikan kartu sejajar dengan sisi barang atau pakai kertas A4.',
        })
      } else {
        placementChecks.push({
          id: 'distance',
          status: 'pass',
          label: 'Garis ukur dekat dengan kartu',
        })
      }
    }
  } else if (mode === 'precise') {
    if (corners.length !== 4) {
      placementChecks.push({
        id: 'complete',
        status: 'fail',
        label: 'Kartu terlihat utuh',
        detail: 'Tandai empat sudut kartu terlebih dahulu.',
      })
    } else {
      const quadAssessment = assessCardQuadPlacement({
        corners,
        cardAspect,
        imageSize: placementImageSize,
        pixels: placementPixels,
      })
      placementChecks.push(...quadAssessment.checks)
    }
    if (step !== 'card' && objectBox) {
      const longestCard =
        corners.length === 4
          ? Math.max(
              ...corners.map((point, index) => {
                const start = pixelPoint(point, viewBoxHeight)
                const end = pixelPoint(corners[(index + 1) % 4], viewBoxHeight)
                return segmentLengthPx({ start, end })
              })
            )
          : 0
      const boxPx = pixelBox(objectBox, viewBoxHeight)
      const boxMax = Math.max(boxPx.width, boxPx.height)
      if (longestCard > 0 && boxMax > longestCard * 2.6) {
        placementChecks.push({
          id: 'distance',
          status: 'warn',
          label: 'Kotak ukur dekat dengan kartu',
          detail:
            'Kotak barang jauh lebih besar daripada kartu. Pastikan kartu sejajar dengan sisi barang atau pakai kertas A4.',
        })
      } else {
        placementChecks.push({
          id: 'distance',
          status: 'pass',
          label: 'Kotak ukur dekat dengan kartu',
        })
      }
    }
  } else if (mode === 'line') {
    if (!cardLine) {
      placementChecks.push({
        id: 'card-line',
        status: 'fail',
        label: 'Garis kartu sudah digambar',
        detail: 'Tarik garis pada salah satu sisi kartu terlebih dahulu.',
      })
    } else {
      placementChecks.push({
        id: 'card-line',
        status: 'pass',
        label: 'Garis kartu sudah digambar',
      })
      placementChecks.push({
        id: 'manual-shape',
        status: 'warn',
        label: 'Cek bentuk kartu otomatis',
        detail:
          'Garis manual tidak bisa mengecek sudut/lengkungan kartu. Gunakan mode presisi bila ragu.',
      })
      if (objectLine) {
        const cardLength = segmentLengthPx(pixelLine(cardLine, viewBoxHeight))
        const objectLength = segmentLengthPx(pixelLine(objectLine, viewBoxHeight))
        if (cardLength > 0 && objectLength > cardLength * 4) {
          placementChecks.push({
            id: 'distance',
            status: 'warn',
            label: 'Garis ukur dekat dengan garis kartu',
            detail:
              'Garis barang jauh lebih panjang daripada garis kartu. Pastikan kartu sejajar dengan sisi barang atau pakai kertas A4.',
          })
        } else {
          placementChecks.push({
            id: 'distance',
            status: 'pass',
            label: 'Garis ukur dekat dengan garis kartu',
          })
        }
      }
    }
  }
  const placementBlocking = placementChecks.some((check) => check.status === 'fail')
  const placementWarnings = placementChecks.filter((check) => check.status === 'warn')
  const placementStatus = placementBlocking
    ? 'fail'
    : placementConfirmed
      ? placementWarnings.length > 0
        ? 'warn'
        : 'pass'
      : 'warn'
  const placementStatusLabel = placementBlocking
    ? 'Perlu diperbaiki'
    : placementConfirmed
      ? placementWarnings.length > 0
        ? 'Siap dengan catatan'
        : 'Siap'
      : 'Belum dikonfirmasi'
  const visibleSavedSets = step === 'result' ? sets.filter((set) => set.key !== currentKey) : sets
  const filledKinds = relevantKinds.filter((kind) => inputValue(kind).trim() !== '')
  const missingKinds = relevantKinds.filter((kind) => inputValue(kind).trim() === '')
  const allDimensionsFilled = missingKinds.length === 0

  return (
    <div className="field-screen measure-screen">
      <header className="measure-screen__head">
        <button type="button" className="field-back" onClick={onClose}>
          <ArrowLeft size={18} /> Kembali
        </button>
        <div>
          <span className="field-eyebrow">Ukur dari foto</span>
          <h2>{itemDisplayName(item.name, item.variantName)}</h2>
        </div>
        <button
          type="button"
          className="measure-help"
          onClick={() => {
            setGuideScreen(0)
            setGuideOpen(true)
          }}
          aria-label="Buka panduan ukur"
        >
          <HelpCircle size={20} />
        </button>
      </header>

      <div className="measure-hint" role="status">
        {hasTargetPhotos ? hint : `Belum ada foto untuk ${currentLabel.toLowerCase()}.`}
      </div>

      {message && <div className="field-inline-notice field-inline-notice--error">{message}</div>}

      {mode === 'line' && hasTargetPhotos && detectionStatus === 'detecting' && (
        <div className="measure-detection-note" role="status">
          Mendeteksi kartu acuan langsung di perangkat…
        </div>
      )}
      {mode === 'line' && hasTargetPhotos && detectionMessage && (
        <div
          className={`measure-detection-note${detectionStatus === 'found' ? ' is-found' : ''}`}
          role="status"
        >
          <span>{detectionMessage}</span>
          {detectionStatus === 'found' && (
            <button type="button" className="field-link-button" onClick={discardDetectedCard}>
              Garis kartu manual
            </button>
          )}
        </div>
      )}

      {!hasTargetPhotos ? (
        <div className="field-empty">
          <strong>Belum ada foto {currentLabel.toLowerCase()}</strong>
          <span>
            Kembali ke barang, tambahkan foto untuk target {currentLabel.toLowerCase()} beserta
            kartu acuan, lalu ukur lagi.
          </span>
          <button type="button" className="field-button field-button--primary" onClick={onClose}>
            Kembali ke barang dan ambil foto
          </button>
        </div>
      ) : (
        <>
          <section className="field-card measure-screen__controls">
            <div className="measure-photo-list">
              {orderedTargetPhotos.map((photo) => (
                <PhotoThumb
                  key={photo.id}
                  photo={photo}
                  fills={currentLabel}
                  active={photo.id === selectedPhoto?.id}
                  onSelect={() => switchPhoto(photo)}
                />
              ))}
            </div>

            <div className="measure-photo-requirement">
              <span className={`measure-badge${photosReady ? '' : ' is-warning'}`}>
                {photosReady ? 'Foto sesuai bentuk' : 'Foto belum lengkap'}
              </span>
              <p className="field-note">
                Saran foto {shapeLabels[shape].toLowerCase()}: {photoRequirementText}.
              </p>
            </div>

            <div className="measure-choice-row measure-shape-row">
              {SHAPES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`field-choice measure-shape${shape === option ? ' is-active' : ''}`}
                  onClick={() => {
                    setShape(option)
                    setMeta(`measureShape:${item.id}`, option).catch(() => undefined)
                    const nextKinds = kindsForShape(option)
                    if (!nextKinds.includes(activeKind)) setActiveKind(nextKinds[0])
                    setStep('card')
                    resetDrawing()
                  }}
                >
                  <ShapePreview shape={option} />
                  <span>{shapeLabels[option]}</span>
                </button>
              ))}
            </div>

            {mode === 'line' && (
              <div
                className="measure-dimension-row field-choice-row"
                role="group"
                aria-label="Dimensi yang diukur"
              >
                {relevantKinds.map((kind) => {
                  const value = setValue(kind)
                  return (
                    <button
                      key={kind}
                      type="button"
                      className={`field-choice${activeKind === kind ? ' is-active' : ''}`}
                      onClick={() => selectKind(kind)}
                    >
                      {dimensionLabel(kind)}
                      {value !== null ? ` · ${formatCm(value)} cm` : ''}
                    </button>
                  )
                })}
              </div>
            )}

            <details className="field-later measure-advanced">
              <summary className="field-later__summary">
                <span>
                  <strong>Pengaturan kartu &amp; target</strong>
                  <small>Default sudah cocok untuk sebagian besar barang</small>
                </span>
                <span className="field-later__state">{currentLabel} · KTP</span>
              </summary>
              <div className="field-later__body">
                <div
                  className="measure-target-row field-choice-row"
                  role="group"
                  aria-label="Target ukur"
                >
                  {TARGETS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      className={`field-choice${targetKind === option.id ? ' is-active' : ''}`}
                      onClick={() => switchTarget(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>

                {targetKind === 'part' && (
                  <label className="field-label measure-part-name">
                    Nama bagian
                    <input
                      className="field-input"
                      value={partName}
                      onChange={(event) => {
                        setPartName(event.target.value)
                        setStep('card')
                        resetDrawing()
                      }}
                      placeholder="Contoh: Tutup botol"
                    />
                  </label>
                )}

                <div className="measure-card-row measure-card-row--inline">
                  <label className="field-label" htmlFor="measure-card">
                    Kartu
                  </label>
                  <select
                    id="measure-card"
                    className="field-input"
                    value={cardId}
                    onChange={(event) => {
                      setCardId(event.target.value)
                      setCorners([])
                      setCardLine(null)
                      setObjectLine(null)
                      setDetectedCard(null)
                      setDetectionStatus('idle')
                      setDetectionMessage(null)
                      setStep('card')
                      setPlacementConfirmed(false)
                      setReferenceSide('auto')
                      changeDrag(null)
                      setMessage(null)
                    }}
                  >
                    {CARD_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} ({cardCmLabel(preset.widthMm)} x{' '}
                        {cardCmLabel(preset.heightMm)} cm)
                      </option>
                    ))}
                    <option value="custom">Kustom</option>
                  </select>
                </div>

                {cardId === 'custom' && (
                  <div className="measure-card-custom">
                    <input
                      className="field-input"
                      inputMode="decimal"
                      value={customWidth}
                      onChange={(event) => {
                        setCustomWidth(event.target.value)
                        setStep('card')
                        resetDrawing()
                      }}
                      aria-label="Lebar kartu (cm)"
                      placeholder="Lebar cm"
                    />
                    <input
                      className="field-input"
                      inputMode="decimal"
                      value={customHeight}
                      onChange={(event) => {
                        setCustomHeight(event.target.value)
                        setStep('card')
                        resetDrawing()
                      }}
                      aria-label="Tinggi kartu (cm)"
                      placeholder="Tinggi cm"
                    />
                  </div>
                )}

                <p className="field-note">
                  Target aktif: <strong>{currentLabel}</strong>. Kartu boleh potret atau mendatar.
                </p>
              </div>
            </details>
          </section>

          <div className="measure-viewport-frame" style={{ aspectRatio: imageAspect }}>
            <div
              ref={viewportRef}
              className={`measure-viewport${panMode && zoom > 1 ? ' is-pan' : ''}${
                scrollLocked ? ' is-scroll' : ''
              }`}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <div className="measure-stage" style={{ width: `${zoom * 100}%` }}>
                {bitmap && photoUrl ? (
                  <img src={photoUrl} alt="Foto barang dengan kartu acuan" draggable={false} />
                ) : (
                  <div className="field-note">Memuat foto...</div>
                )}

                <svg
                  className="measure-overlay"
                  viewBox={`0 0 ${VIEW_BOX_WIDTH} ${viewBoxHeight}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  {step !== 'result' && (
                    <g className="measure-guides">
                      {[1 / 3, 2 / 3].map((fraction) => (
                        <line
                          key={`guide-v-${fraction}`}
                          x1={fraction * VIEW_BOX_WIDTH}
                          y1={0}
                          x2={fraction * VIEW_BOX_WIDTH}
                          y2={viewBoxHeight}
                          className="measure-guide-line"
                        />
                      ))}
                      {[1 / 3, 2 / 3].map((fraction) => (
                        <line
                          key={`guide-h-${fraction}`}
                          x1={0}
                          y1={fraction * viewBoxHeight}
                          x2={VIEW_BOX_WIDTH}
                          y2={fraction * viewBoxHeight}
                          className="measure-guide-line"
                        />
                      ))}
                    </g>
                  )}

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

                  {mode === 'line' && detectedCard && corners.length === 4 && step !== 'result' && (
                    <>
                      <polygon
                        points={corners
                          .map((point) => `${point.x * VIEW_BOX_WIDTH},${point.y * viewBoxHeight}`)
                          .join(' ')}
                        className="measure-polygon"
                      />
                      {corners.map((point, index) => (
                        <g key={`detected-${index}`}>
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
                    </>
                  )}

                  {mode === 'precise' && step !== 'card' && objectBox && (
                    <BoxShape
                      box={objectBox}
                      viewBoxHeight={viewBoxHeight}
                      variant="object"
                      handles={step !== 'result' && !draftBox}
                    />
                  )}

                  {mode === 'line' && cardLine && (
                    <LineShape
                      line={cardLine}
                      viewBoxHeight={viewBoxHeight}
                      variant="card"
                      handles={step !== 'result' && !draftLine && !scrollMode}
                    />
                  )}

                  {mode === 'line' && objectLine && step !== 'card' && (
                    <LineShape
                      line={objectLine}
                      viewBoxHeight={viewBoxHeight}
                      variant="object"
                      handles={step === 'object' && !draftLine && !scrollMode}
                    />
                  )}

                  {mode === 'line' && draftLine && (
                    <LineShape
                      line={draftLine}
                      viewBoxHeight={viewBoxHeight}
                      variant={drag?.kind === 'line' && drag.target === 'card' ? 'card' : 'object'}
                      handles={false}
                    />
                  )}

                  {mode === 'precise' && draftBox && (
                    <BoxShape
                      box={draftBox}
                      viewBoxHeight={viewBoxHeight}
                      variant="object"
                      handles={false}
                    />
                  )}
                </svg>

                {showHand && (
                  <div className="measure-hand" aria-hidden="true">
                    <span />
                    {mode === 'line'
                      ? 'Tarik garis dari ujung ke ujung'
                      : 'Tarik dari sudut ke sudut'}
                  </div>
                )}
              </div>

              {drag &&
                (drag.kind === 'draw' ||
                  drag.kind === 'line' ||
                  drag.kind === 'corner' ||
                  (drag.kind === 'box' && drag.handle !== 'move')) && (
                  <canvas ref={loupeRef} className="measure-loupe" aria-hidden="true" />
                )}
            </div>
            {step !== 'result' && (
              <button
                type="button"
                className={`measure-input-toggle${scrollMode ? ' is-scroll' : ''}`}
                aria-pressed={scrollMode}
                aria-label={
                  scrollMode
                    ? 'Aktifkan gambar garis'
                    : 'Aktifkan gulir halaman tanpa menarik garis'
                }
                title={
                  scrollMode ? 'Kembali ke mode gambar garis' : 'Geser layar tanpa menarik garis'
                }
                onClick={toggleScrollMode}
              >
                {scrollMode ? <Pencil size={14} /> : <Move size={14} />}
                {scrollMode ? 'Gambar' : 'Gulir'}
              </button>
            )}
          </div>

          {zoom > 1 && (
            <p className="field-note measure-zoom-hint" role="status">
              Zoom {zoom.toFixed(2)}×. Cubit dua jari atau tombol <strong>Geser foto</strong> untuk
              memindahkan foto. Tarik ujung garis perlahan; loupe memperbesar area di sekitar jari.
            </p>
          )}

          {mode === 'line' && (
            <div className="measure-plane-warning" role="note">
              <strong>Penting:</strong> letakkan kartu <strong>sejajar dan sebidang</strong> dengan
              sisi barang yang diukur, serta <strong>sama jauh dari kamera</strong>. Kartu boleh
              mendatar atau dipegang tegak selama sejajar dengan sisi yang diukur — jangan
              menaruhnya di depan atau di belakang barang. Untuk barang panjang, pakai kertas A4.
            </div>
          )}

          {mode === 'line' && usingDetectedCard && step !== 'result' && (
            <div className="measure-ref-side measure-ref-side--auto" role="status">
              <span className="field-label">Acuan kartu terdeteksi otomatis</span>
              <strong>
                Sisi atas kartu ={' '}
                {shownReferenceSide === 'long'
                  ? `sisi panjang (${cardCmLabel(longCardMm)} cm)`
                  : `sisi pendek (${cardCmLabel(shortCardMm)} cm)`}
              </strong>
              <span className="field-note">
                Dihitung dari bentuk kartu terdeteksi. Jika kartu tampak miring atau hasil terasa
                aneh, geser sudut kartu atau gunakan mode presisi.
              </span>
            </div>
          )}

          {mode === 'line' && !usingDetectedCard && cardLine && step !== 'result' && (
            <div className="measure-ref-side" role="group" aria-label="Sisi kartu yang digambar">
              <span className="field-label">Sisi kartu yang Anda gambar adalah</span>
              <div className="measure-ref-side__buttons">
                <button
                  type="button"
                  className={`field-choice${shownReferenceSide === 'long' ? ' is-active' : ''}`}
                  onClick={() => {
                    setReferenceSide('long')
                    setMessage(null)
                  }}
                >
                  Sisi panjang ({cardCmLabel(longCardMm)} cm)
                </button>
                <button
                  type="button"
                  className={`field-choice${shownReferenceSide === 'short' ? ' is-active' : ''}`}
                  onClick={() => {
                    setReferenceSide('short')
                    setMessage(null)
                  }}
                >
                  Sisi pendek ({cardCmLabel(shortCardMm)} cm)
                </button>
              </div>
              <span className="field-note">
                Pilih sesuai sisi kartu yang benar-benar Anda tarik. Sisi panjang adalah tepi
                terpanjang kartu; salah pilih sisi membuat hasil meleset jauh.
              </span>
            </div>
          )}

          {step !== 'result' && placementChecks.length > 0 && (
            <section
              className={`field-card measure-placement is-${placementStatus}`}
              aria-label="Cek posisi kartu"
            >
              <div className="measure-placement__head">
                <div>
                  <span className="field-eyebrow">Cek posisi kartu</span>
                  <h3>Pastikan kartu sejajar &amp; lurus</h3>
                </div>
                <span className={`measure-placement__badge is-${placementStatus}`}>
                  {placementStatusLabel}
                </span>
              </div>
              <ul className="measure-placement__list">
                {placementChecks.map((check) => {
                  const Icon =
                    check.status === 'pass'
                      ? CheckCircle2
                      : check.status === 'warn'
                        ? AlertTriangle
                        : XCircle
                  return (
                    <li key={check.id} className={`is-${check.status}`}>
                      <Icon size={18} aria-hidden="true" />
                      <div>
                        <strong>{check.label}</strong>
                        {check.detail && <span>{check.detail}</span>}
                      </div>
                    </li>
                  )
                })}
              </ul>
              <label className="measure-confirm">
                <input
                  type="checkbox"
                  checked={placementConfirmed}
                  onChange={(event) => setPlacementConfirmed(event.target.checked)}
                />
                <span>
                  <strong>Kartu sejajar dengan sisi barang &amp; sama jauh dari kamera.</strong>{' '}
                  Kartu dan sisi barang berada di bidang yang sama; kartu boleh mendatar atau tegak
                  selama sejajar, bukan di depan atau di belakang barang.
                </span>
              </label>
              <div className="measure-placement__foot">
                <button
                  type="button"
                  className="field-link-button"
                  onClick={() => {
                    setGuideScreen(1)
                    setGuideOpen(true)
                  }}
                >
                  Lihat contoh posisi benar/salah
                </button>
                {(!placementConfirmed || placementBlocking) && (
                  <span className="measure-placement__hint">
                    {placementBlocking
                      ? 'Perbaiki tanda merah dulu, lalu centang konfirmasi.'
                      : 'Centang konfirmasi untuk melanjutkan.'}
                  </span>
                )}
              </div>
            </section>
          )}

          {step !== 'result' && (
            <button
              type="button"
              className="field-button field-button--primary measure-next"
              onClick={() => void nextStep()}
              disabled={saving}
            >
              {step === 'card' ? 'Lanjut ke barang' : 'Lihat hasil'}
            </button>
          )}

          <div className="measure-actions">
            <button
              type="button"
              className="field-button"
              onClick={() => {
                if (mode === 'line' && detectedCard) {
                  setObjectLine(null)
                  setEditedFields({})
                  changeDrag(null)
                  setMessage(null)
                  setStep('object')
                  return
                }
                setStep('card')
                resetDrawing()
              }}
            >
              <RotateCcw size={15} /> Ulang
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoomAroundCenter(zoom - 0.25)}
              disabled={zoom <= 1}
              aria-label="Perkecil"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="field-button"
              onClick={() => setZoomAroundCenter(zoom + 0.25)}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Perbesar"
            >
              <ZoomIn size={15} />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                className="field-button measure-pan-toggle"
                aria-pressed={panMode}
                onClick={() => {
                  panRef.current = null
                  changeDrag(null)
                  setScrollMode(false)
                  setPanMode((current) => !current)
                }}
              >
                <Move size={15} /> {panMode ? 'Selesai geser' : 'Geser foto'}
              </button>
            )}
            <button
              type="button"
              className="field-link-button measure-mode-link"
              onClick={() => switchMode(mode === 'line' ? 'precise' : 'line')}
            >
              {mode === 'line' ? 'Foto miring? Pakai mode presisi' : 'Kembali ke mode garis'}
            </button>
          </div>

          {visibleSavedSets.length > 0 && (
            <section className="field-card measure-saved-sets">
              <h3>Set ukur tersimpan</h3>
              {visibleSavedSets.map((set) => {
                const values = setValues(set)
                const parts = (Object.keys(values) as Kind[]).map(
                  (kind) => `${dimensionLabel(kind)} ${formatCm(values[kind]!)} cm`
                )
                return (
                  <div
                    key={set.key}
                    className={`measure-saved-set${set.key === currentKey ? ' is-active' : ''}`}
                  >
                    <div>
                      <strong>{set.target.label}</strong>
                      <span>{parts.length > 0 ? parts.join(' · ') : 'Belum ada angka'}</span>
                    </div>
                    <button
                      type="button"
                      className="field-button"
                      disabled={saving}
                      onClick={() => void applySavedSet(set)}
                    >
                      {set.key === currentKey ? 'Terapkan ke barang' : 'Pakai ukuran ini'}
                    </button>
                  </div>
                )
              })}
            </section>
          )}

          <section className="field-card measure-result" ref={resultRef}>
            {step !== 'result' && (
              <div className="measure-result__meta">
                <span>
                  Langkah {step === 'card' ? '1' : '2'} dari 2 ·{' '}
                  {mode === 'line' ? 'Mode garis' : 'Mode presisi'}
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
                    onClick={() => {
                      setGuideScreen(0)
                      setGuideOpen(true)
                    }}
                  >
                    Kenapa ukuran meleset?
                  </button>
                </>
              )}

            {step === 'result' && (
              <>
                <div className="measure-result__meta">
                  <span>
                    Target: <strong>{currentLabel}</strong> · {shapeLabels[shape]}
                    {mode === 'line' && shownReferenceSide && (
                      <> · Acuan: sisi {shownReferenceSide === 'long' ? 'panjang' : 'pendek'}</>
                    )}
                  </span>
                  <strong
                    className={`measure-quality is-${
                      mode === 'line'
                        ? 'estimate'
                        : (currentSet?.measurements[activeKind]?.quality ?? 'fair')
                    }`}
                  >
                    {mode === 'line'
                      ? 'Estimasi'
                      : (qualityLabels[currentSet?.measurements[activeKind]?.quality ?? 'fair'] ??
                        'Cukup')}
                  </strong>
                </div>

                <div
                  className={`measure-next-kind${allDimensionsFilled ? ' is-complete' : ''}`}
                  role="status"
                >
                  {allDimensionsFilled ? (
                    <>
                      <strong>
                        Semua ukuran sudah terisi ({filledKinds.length}/{relevantKinds.length})
                      </strong>
                      <span>Periksa angka di bawah, lalu terapkan ke barang.</span>
                    </>
                  ) : (
                    <>
                      <strong>
                        Ukuran belum lengkap ({filledKinds.length}/{relevantKinds.length})
                      </strong>
                      <span>
                        Lanjut ukur {missingKinds.map(dimensionLabel).join(', ').toLowerCase()} dari
                        foto yang sesuai, atau ketik manual di bawah.
                      </span>
                      <div className="measure-next-kind__actions">
                        {missingKinds.map((kind, index) => {
                          const supportingPhoto = orderedTargetPhotos.find((itemPhoto) =>
                            photoSupportsKind(itemPhoto, kind)
                          )
                          return (
                            <button
                              key={kind}
                              type="button"
                              className={`field-button${index === 0 ? ' field-button--primary' : ''}`}
                              onClick={() => startMeasureKind(kind)}
                            >
                              Ukur {dimensionLabel(kind)}
                              {supportingPhoto
                                ? ` (foto ${sideLabels[supportingPhoto.side] ?? supportingPhoto.side})`
                                : ''}
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>

                <div className="measure-result__values">
                  <div>
                    <span>Foto</span>
                    <strong>{sideLabels[selectedSide] ?? selectedSide}</strong>
                  </div>
                  <div>
                    <span>Bentuk</span>
                    <strong>{shapeLabels[shape]}</strong>
                  </div>
                  <div>
                    <span>Metode</span>
                    <strong>
                      {mode === 'line'
                        ? usingDetectedCard
                          ? 'Garis (kartu terdeteksi)'
                          : 'Garis'
                        : 'Presisi'}
                    </strong>
                  </div>
                </div>

                <div className="measure-field-grid">
                  {relevantKinds.map((kind) => (
                    <label key={kind} className="measure-field">
                      <span>{dimensionLabel(kind)} (cm)</span>
                      <input
                        className="field-input"
                        inputMode="decimal"
                        value={inputValue(kind)}
                        onChange={(event) =>
                          setEditedFields((current) => ({ ...current, [kind]: event.target.value }))
                        }
                      />
                    </label>
                  ))}
                </div>

                <p className="field-note">
                  Perkiraan CBM:{' '}
                  {cbmPreview === null ? 'lengkapi angka' : `${cbmPreview.toFixed(6)} m3`} — Bukan
                  angka final untuk data produk.
                </p>
                {mode === 'line' && (
                  <p className="field-note">
                    Estimasi garis menganggap kartu dan barang sejajar di bidang yang sama. Pastikan
                    kartu <strong>sejajar dan sama jauh dari kamera</strong> dengan sisi barang
                    (boleh mendatar atau tegak); jika kartu atau barang lebih dekat ke kamera, hasil
                    bisa meleset.
                    {usingDetectedCard &&
                      ' Geometri kartu dideteksi offline dari piksel foto; geser sudut atau perbesar foto bila posisinya meleset.'}
                  </p>
                )}
                {placementChecks.some(
                  (check) => check.status === 'warn' || check.status === 'fail'
                ) && (
                  <ul className="measure-result__warnings">
                    {placementChecks
                      .filter((check) => check.status === 'warn' || check.status === 'fail')
                      .map((check) => (
                        <li key={`placement-result-${check.id}`}>
                          <strong>{check.label}:</strong> {check.detail}
                        </li>
                      ))}
                  </ul>
                )}

                {lineAssessment && lineAssessment.reasons.length > 0 && (
                  <ul className="measure-result__warnings">
                    {lineAssessment.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}

                <div className="measure-result__actions">
                  <button type="button" className="field-button" onClick={retakeDimension}>
                    Ukur ulang dimensi ini
                  </button>
                  <button
                    type="button"
                    className={`field-button${allDimensionsFilled ? ' field-button--primary' : ''}`}
                    disabled={saving || !photosReady}
                    onClick={() => void applyCurrentSet()}
                  >
                    <Check size={16} />
                    {saving ? 'Menyimpan...' : 'Terapkan ke barang'}
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {guideOpen && <MeasureGuide initialScreen={guideScreen} onClose={finishGuide} />}
    </div>
  )
}

function LineShape({
  line,
  viewBoxHeight,
  variant,
  handles,
}: {
  line: LineSegment
  viewBoxHeight: number
  variant: 'card' | 'object'
  handles: boolean
}) {
  const x1 = line.start.x * VIEW_BOX_WIDTH
  const y1 = line.start.y * viewBoxHeight
  const x2 = line.end.x * VIEW_BOX_WIDTH
  const y2 = line.end.y * viewBoxHeight

  return (
    <g className={`measure-line-line measure-line-line--${variant}`}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} className="measure-line__stroke" />
      {handles && (
        <>
          <circle cx={x1} cy={y1} r={HANDLE_RADIUS} className="measure-handle" />
          <circle cx={x2} cy={y2} r={HANDLE_RADIUS} className="measure-handle" />
        </>
      )}
    </g>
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
  fills,
  active,
  onSelect,
}: {
  photo: LocalPhoto
  fills: string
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
      <small>{sideLabels[photo.side] ?? photo.side}</small>
      <em>{fills}</em>
    </button>
  )
}
