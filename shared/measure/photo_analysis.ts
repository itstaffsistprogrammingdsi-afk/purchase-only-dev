import { computeHomography, distanceMm, referenceCornersForQuad, type Point } from './geometry.js'
import type { ShapeKind } from './shapes.js'

export type PhotoCardReference = {
  id: string
  name: string
  widthMm: number
  heightMm: number
}

export type PhotoCardQuad = [Point, Point, Point, Point]

export type PhotoMeasurementInput = {
  shape: ShapeKind
  lengthMm?: number | null
  widthMm?: number | null
  heightMm?: number | null
  diameterMm?: number | null
}

const CARD_PRESETS: PhotoCardReference[] = [
  { id: 'ktp', name: 'KTP / kartu ATM', widthMm: 85.6, heightMm: 53.98 },
  { id: 'a4', name: 'Kertas A4', widthMm: 297, heightMm: 210 },
]

const MAX_DIMENSION_MM = 5000
const MIN_LINE_PX = 8

export function photoCardPresets(): PhotoCardReference[] {
  return CARD_PRESETS.map((card) => ({ ...card }))
}

function validPoint(point: Point) {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= 0 &&
    point.x <= 1 &&
    point.y >= 0 &&
    point.y <= 1
  )
}

function toPixels(point: Point, imageWidth: number, imageHeight: number): Point {
  return { x: point.x * imageWidth, y: point.y * imageHeight }
}

export function measurePhotoLine(input: {
  corners: PhotoCardQuad
  imageWidth: number
  imageHeight: number
  card: Pick<PhotoCardReference, 'widthMm' | 'heightMm'>
  line: { start: Point; end: Point }
}): number | null {
  const { corners, imageWidth, imageHeight, card, line } = input
  if (
    !(imageWidth > 0) ||
    !(imageHeight > 0) ||
    !(card.widthMm > 0) ||
    !(card.heightMm > 0) ||
    !Array.isArray(corners) ||
    corners.length !== 4 ||
    !corners.every(validPoint) ||
    !validPoint(line.start) ||
    !validPoint(line.end)
  ) {
    return null
  }

  const cornersPx = corners.map((point) => toPixels(point, imageWidth, imageHeight))
  const startPx = toPixels(line.start, imageWidth, imageHeight)
  const endPx = toPixels(line.end, imageWidth, imageHeight)
  if (Math.hypot(endPx.x - startPx.x, endPx.y - startPx.y) < MIN_LINE_PX) return null

  const homography = computeHomography(
    cornersPx,
    referenceCornersForQuad(cornersPx, {
      widthMm: card.widthMm,
      heightMm: card.heightMm,
    })
  )
  if (!homography) return null

  try {
    const lengthMm = distanceMm(homography, startPx, endPx)
    if (!Number.isFinite(lengthMm) || lengthMm <= 0 || lengthMm > MAX_DIMENSION_MM) return null
    return Math.round(lengthMm * 10) / 10
  } catch {
    return null
  }
}

function round2(value: number) {
  return Math.round(value * 100) / 100
}

function mmValue(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

export function dimensionsCmFromMm(input: PhotoMeasurementInput) {
  const cm = (value: number | null | undefined) => round2(mmValue(value) / 10)
  if (input.shape === 'sphere') {
    return { lengthCm: 0, widthCm: 0, heightCm: 0, diameterCm: cm(input.diameterMm) }
  }
  if (input.shape === 'cylinder') {
    return {
      lengthCm: 0,
      widthCm: 0,
      heightCm: cm(input.heightMm),
      diameterCm: cm(input.diameterMm),
    }
  }
  return {
    lengthCm: cm(input.lengthMm),
    widthCm: cm(input.widthMm),
    heightCm: cm(input.heightMm),
    diameterCm: 0,
  }
}

export function cbmFromDimensionsMm(input: PhotoMeasurementInput) {
  const length = mmValue(input.lengthMm)
  const width = mmValue(input.widthMm)
  const height = mmValue(input.heightMm)
  const diameter = mmValue(input.diameterMm)
  let cbm = 0
  if (input.shape === 'sphere') {
    cbm = (Math.PI * diameter ** 3) / 6 / 1_000_000_000
  } else if (input.shape === 'cylinder') {
    cbm = (Math.PI * diameter ** 2 * height) / 4 / 1_000_000_000
  } else {
    cbm = (length * width * height) / 1_000_000_000
  }
  if (!Number.isFinite(cbm) || cbm <= 0) return 0
  return Math.round(cbm * 1_000_000) / 1_000_000
}
