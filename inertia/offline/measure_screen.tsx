import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, HelpCircle, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import {
  boundingBoxMm,
  computeHomography,
  measureLineMm,
  referenceCorners,
  referenceSideForLine,
  segmentLengthPx,
  type LineSegment,
  type Point,
  type ReferenceSide,
} from '@shared/measure/geometry'
import { assessLineView, assessView } from '@shared/measure/quality'
import { shapeLabels, type ShapeKind, type ViewKind } from '@shared/measure/shapes'
import {
  dimensionLabel,
  kindsForShape,
  photoRequirementGroups,
  photoRequirementSatisfied,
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

function formatMm(value: number) {
  return String(roundMmField(value))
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
  if (shape === 'sphere') return { diameter: (widthMm + heightMm) / 2 }
  if (shape === 'cylinder') {
    return side === 'top' || side === 'bottom'
      ? { diameter: widthMm }
      : { diameter: widthMm, height: heightMm }
  }
  if (side === 'left' || side === 'right') return { width: widthMm }
  if (side === 'top' || side === 'bottom') return { length: widthMm, width: heightMm }
  return { length: widthMm, height: heightMm }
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
  const [customWidth, setCustomWidth] = useState('100')
  const [customHeight, setCustomHeight] = useState('60')
  const [cardBox, setCardBox] = useState<Box | null>(null)
  const [objectBox, setObjectBox] = useState<Box | null>(null)
  const [corners, setCorners] = useState<Point[]>([])
  const [cardLine, setCardLine] = useState<LineSegment | null>(null)
  const [objectLine, setObjectLine] = useState<LineSegment | null>(null)
  const [referenceSide, setReferenceSide] = useState<'auto' | ReferenceSide>('auto')
  const [drag, setDrag] = useState<DragState | null>(null)
  const [zoom, setZoom] = useState(1)
  const [editedFields, setEditedFields] = useState<Partial<Record<Kind, string>>>({})
  const [bitmapState, setBitmapState] = useState<{
    url: string
    image: HTMLImageElement
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [showHand, setShowHand] = useState(false)

  const viewportRef = useRef<HTMLDivElement>(null)
  const resultRef = useRef<HTMLElement>(null)
  const previousStep = useRef<Step>(step)
  const loupeRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const pinch = useRef<{ distance: number; zoom: number } | null>(null)
  const handTimer = useRef<number | null>(null)

  const currentKey = targetKey(targetKind, targetKind === 'part' ? partName : null)
  const currentLabel = targetLabel(targetKind, targetKind === 'part' ? partName : null)
  const relevantKinds = useMemo(() => kindsForShape(shape), [shape])

  const targetPhotos = useMemo(
    () => photos.filter((photo) => photoTarget(photo).key === currentKey),
    [photos, currentKey]
  )
  const selectedPhoto =
    targetPhotos.find((photo) => photo.id === selectedPhotoId) ?? targetPhotos[0] ?? null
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
    Promise.all([
      listPhotos(item.id),
      listMeasurementsForItem(item.id),
      getMeta<ShapeKind>(`measureShape:${item.id}`),
    ])
      .then(([photoRows, measurementList, savedShape]) => {
        if (!active) return
        setPhotos(photoRows)
        setMeasurementRows(measurementList)
        if (savedShape && SHAPES.includes(savedShape)) setShape(savedShape)
      })
      .catch(() => setMessage('Foto atau hasil ukur item tidak dapat dibaca.'))
    return () => {
      active = false
    }
  }, [item.id])

  useEffect(() => {
    let active = true
    getMeta<boolean>('measureGuideSeen')
      .then((seen) => {
        if (active && !seen) setGuideOpen(true)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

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

  const longCardMm = card ? Math.max(card.widthMm, card.heightMm) : 0
  const shortCardMm = card ? Math.min(card.widthMm, card.heightMm) : 0
  const cardMmLabel = (value: number) => String(Math.round(value * 100) / 100).replace('.', ',')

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
    return value === null ? '' : formatMm(value)
  }

  const cbmPreview = useMemo(() => {
    const parsed = (kind: Kind) => {
      const raw = editedFields[kind]
      if (raw !== undefined) {
        const value = Number(raw.replace(',', '.'))
        return Number.isFinite(value) && value > 0 ? value : 0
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

  const hint =
    mode === 'precise'
      ? step === 'card'
        ? 'Tandai 4 sudut kartu: kiri-atas, lalu searah jarum jam'
        : step === 'object'
          ? 'Gambar kotak mengelilingi bagian barang yang diukur'
          : 'Periksa hasil, edit bila perlu, lalu terapkan'
      : step === 'card'
        ? `Tarik garis di kartu (kartu & barang sebidang), searah ${dimensionLabel(activeKind)}`
        : step === 'object'
          ? `Tarik garis dari ujung ke ujung ${dimensionLabel(activeKind)} pada ${currentLabel.toLowerCase()}`
          : 'Periksa hasil, edit bila perlu, lalu terapkan'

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

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    const point = normalizedPoint(event)
    if (!point) return

    pointers.current.set(event.pointerId, point)
    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()]
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      if (distance > 0) {
        pinch.current = { distance, zoom }
        changeDrag(null)
      }
      return
    }

    if (mode === 'line') {
      const target = step === 'card' ? 'card' : step === 'object' ? 'object' : null
      if (!target) return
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

    if (pointers.current.size === 2 && pinch.current) {
      const [first, second] = [...pointers.current.values()]
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      if (distance > 0) {
        const next = pinch.current.zoom * (distance / pinch.current.distance)
        setZoom(Number(clamp(next, 1, 3).toFixed(2)))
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
      setCorners((currentCorners) =>
        currentCorners.map((corner, index) =>
          index === current.index ? { x: clamp(point.x, 0, 1), y: clamp(point.y, 0, 1) } : corner
        )
      )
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
        if (current.target === 'card') setCardLine(segment)
        else setObjectLine(segment)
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
    if (drag.kind === 'corner') return

    let center: Point | null = null
    if (drag.kind === 'draw' || drag.kind === 'line') {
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
    const size = 128
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext('2d')
    if (!context) return

    const sourceWidth = bitmap.naturalWidth * 0.16
    const sourceHeight = bitmap.naturalHeight * 0.16
    const sourceX = center.x * bitmap.naturalWidth - sourceWidth / 2
    const sourceY = center.y * bitmap.naturalHeight - sourceHeight / 2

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

  function resetDrawing() {
    setCardBox(null)
    setObjectBox(null)
    setCorners([])
    setCardLine(null)
    setObjectLine(null)
    setReferenceSide('auto')
    setEditedFields({})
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

  function selectKind(kind: Kind) {
    setActiveKind(kind)
    setStep('card')
    setCardLine(null)
    setObjectLine(null)
    changeDrag(null)
    setMessage(null)
  }

  function retakeDimension() {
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
      if (!cardLine || !objectLine) {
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
        setMessage('Ukuran melebihi 5000 mm.')
        return
      }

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
        points: {
          cardStart: cardLine.start,
          cardEnd: cardLine.end,
          start: objectLine.start,
          end: objectLine.end,
          targetKind,
          targetName: targetKind === 'part' ? partName.trim() || null : null,
          referenceSide: lineGeometry.referenceSide,
        },
        reference: { name: card.name, widthMm: card.widthMm, heightMm: card.heightMm },
        measuredMm: roundMmField(lineGeometry.lengthMm),
        correctedMm: null,
        quality: lineAssessment.quality,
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
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 5000) {
        setMessage(`Isi ${dimensionLabel(kind).toLowerCase()} antara 0 dan 5000 mm.`)
        return
      }
      patch[`${kind}Mm`] = roundMmField(parsed)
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
      setNotice(`Ukuran ${set.target.label} dipakai untuk item pembelian.`)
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

  function lineDraft(): LineSegment | null {
    if (drag?.kind !== 'line') return null
    if (drag.mode === 'draw') return { start: drag.start, end: drag.current }
    if (drag.mode === 'move-start') return { start: drag.current, end: drag.anchor }
    return { start: drag.anchor, end: drag.current }
  }

  const draftBox = drag?.kind === 'draw' ? boxFromPoints(drag.start, drag.current) : null
  const draftLine = lineDraft()
  const hasTargetPhotos = targetPhotos.length > 0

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
        {hasTargetPhotos ? hint : `Belum ada foto untuk ${currentLabel.toLowerCase()}.`}
      </div>

      {message && <div className="field-inline-notice field-inline-notice--error">{message}</div>}

      {!hasTargetPhotos ? (
        <div className="field-empty">
          <strong>Belum ada foto {currentLabel.toLowerCase()}</strong>
          <span>
            Kembali ke item, tambahkan foto untuk target {currentLabel.toLowerCase()} beserta kartu
            acuan, lalu ukur lagi.
          </span>
          <button type="button" className="field-button field-button--primary" onClick={onClose}>
            Kembali ke item dan ambil foto
          </button>
        </div>
      ) : (
        <>
          <section className="field-card measure-screen__controls">
            <div className="measure-photo-list">
              {targetPhotos.map((photo) => (
                <PhotoThumb
                  key={photo.id}
                  photo={photo}
                  fills={currentLabel}
                  active={photo.id === selectedPhoto?.id}
                  onSelect={() => switchPhoto(photo)}
                />
              ))}
            </div>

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
                      {value !== null ? ` · ${formatMm(value)} mm` : ''}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="measure-card-row measure-card-row--inline">
              <label className="field-label" htmlFor="measure-card">
                Kartu
              </label>
              <select
                id="measure-card"
                className="field-input"
                value={cardId}
                onChange={(event) => setCardId(event.target.value)}
              >
                {CARD_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} ({preset.widthMm} x {preset.heightMm} mm)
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

            <p className="field-note">
              Target aktif: <strong>{currentLabel}</strong>. Kartu boleh potret atau mendatar;
              setelah garis kartu ditarik, pilih sisi yang digambar. Letakkan kartu dan barang di
              bidang yang sama dan jangan mengangkat barang saat mengukur.
            </p>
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
                  <div className="field-note">Memuat foto...</div>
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
                      handles={step === 'card' && !draftLine}
                    />
                  )}

                  {mode === 'line' && objectLine && step !== 'card' && (
                    <LineShape
                      line={objectLine}
                      viewBoxHeight={viewBoxHeight}
                      variant="object"
                      handles={step === 'object' && !draftLine}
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
                  (drag.kind === 'box' && drag.handle !== 'move')) && (
                  <canvas ref={loupeRef} className="measure-loupe" aria-hidden="true" />
                )}
            </div>
          </div>

          {mode === 'line' && (
            <div className="measure-plane-warning" role="note">
              <strong>Penting:</strong> letakkan kartu dan barang di permukaan yang sama. Jangan
              memegang/mengangkat barang — barang yang lebih dekat ke kamera akan terbaca lebih
              besar.
            </div>
          )}

          {mode === 'line' && cardLine && step !== 'result' && (
            <div className="measure-ref-side" role="group" aria-label="Sisi kartu yang digambar">
              <span className="field-label">Garis kartu yang digambar adalah</span>
              <div className="measure-ref-side__buttons">
                <button
                  type="button"
                  className={`field-choice${effectiveReferenceSide === 'long' ? ' is-active' : ''}`}
                  onClick={() => {
                    setReferenceSide('long')
                    setMessage(null)
                  }}
                >
                  Sisi panjang ({cardMmLabel(longCardMm)} mm)
                </button>
                <button
                  type="button"
                  className={`field-choice${
                    effectiveReferenceSide === 'short' ? ' is-active' : ''
                  }`}
                  onClick={() => {
                    setReferenceSide('short')
                    setMessage(null)
                  }}
                >
                  Sisi pendek ({cardMmLabel(shortCardMm)} mm)
                </button>
              </div>
              <span className="field-note">
                Dipilih otomatis dari arah garis; koreksi bila sisi yang digambar berbeda.
              </span>
            </div>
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
                setStep('card')
                setCardBox(null)
                setObjectBox(null)
                setCorners([])
                setCardLine(null)
                setObjectLine(null)
                setEditedFields({})
                changeDrag(null)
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
              onClick={() => switchMode(mode === 'line' ? 'precise' : 'line')}
            >
              {mode === 'line' ? 'Foto miring? Pakai mode presisi' : 'Kembali ke mode garis'}
            </button>
          </div>

          {sets.length > 0 && (
            <section className="field-card measure-saved-sets">
              <h3>Set ukur tersimpan</h3>
              {sets.map((set) => {
                const values = setValues(set)
                const parts = (Object.keys(values) as Kind[]).map(
                  (kind) => `${dimensionLabel(kind)} ${formatMm(values[kind]!)} mm`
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
                      Gunakan untuk item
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
                    onClick={() => setGuideOpen(true)}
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
                    {mode === 'line' && effectiveReferenceSide && (
                      <> · Acuan: sisi {effectiveReferenceSide === 'long' ? 'panjang' : 'pendek'}</>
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
                    <strong>{mode === 'line' ? 'Garis' : 'Presisi'}</strong>
                  </div>
                </div>

                <div className="measure-field-grid">
                  {relevantKinds.map((kind) => (
                    <label key={kind} className="measure-field">
                      <span>{dimensionLabel(kind)} (mm)</span>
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
                  angka final untuk master produk.
                </p>
                {mode === 'line' && (
                  <p className="field-note">
                    Estimasi garis menganggap kartu dan barang sejajar di bidang yang sama. Jika
                    barang dipegang/diangkat lebih dekat ke kamera, hasil akan terlalu besar.
                  </p>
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
                    className="field-button field-button--primary"
                    disabled={saving || !photosReady}
                    onClick={() => void applyCurrentSet()}
                  >
                    <Check size={16} />
                    {saving ? 'Menyimpan...' : 'Gunakan untuk item pembelian'}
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
