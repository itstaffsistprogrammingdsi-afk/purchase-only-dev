import { worstQuality, type Quality } from './quality.js'

export type ShapeKind = 'box' | 'cylinder' | 'sphere' | 'irregular'
export type ViewKind = 'front' | 'side'

export type ViewMeasurement = {
  view: ViewKind
  widthMm: number
  heightMm: number
  quality: Quality
}

export type DimensionResult = {
  lengthMm?: number
  widthMm?: number
  heightMm?: number
  diameterMm?: number
  quality: Quality
  warnings: string[]
}

export const shapeLabels: Record<ShapeKind, string> = {
  box: 'Kotak / balok',
  cylinder: 'Tabung',
  sphere: 'Bola',
  irregular: 'Tidak beraturan',
}

export const MAX_DIMENSION_MM = 5000
const HEIGHT_TOLERANCE = 0.08

function validSize(value: number) {
  return Number.isFinite(value) && value > 0 && value <= MAX_DIMENSION_MM
}

function rounded(value: number) {
  return Math.round(value)
}

function rejected(message: string): DimensionResult {
  return { quality: 'rejected', warnings: [message] }
}

function viewFor(views: ViewMeasurement[], view: ViewKind) {
  return views.find((row) => row.view === view)
}

function combineViews(left: ViewMeasurement, right: ViewMeasurement) {
  let quality = worstQuality(left.quality, right.quality)
  const warnings: string[] = []

  if (!validSize(left.widthMm) || !validSize(left.heightMm)) {
    return rejected('Ukuran sisi depan tidak masuk akal.')
  }

  if (!validSize(right.widthMm) || !validSize(right.heightMm)) {
    return rejected('Ukuran sisi samping tidak masuk akal.')
  }

  const tallest = Math.max(left.heightMm, right.heightMm)
  const difference = Math.abs(left.heightMm - right.heightMm) / tallest
  if (difference > HEIGHT_TOLERANCE) {
    quality = worstQuality(quality, 'fair')
    warnings.push('Tinggi dari dua foto berbeda lebih dari 8%; periksa hasil.')
  }

  return {
    lengthMm: rounded(left.widthMm),
    widthMm: rounded(right.widthMm),
    heightMm: rounded((left.heightMm + right.heightMm) / 2),
    quality,
    warnings,
  }
}

/**
 * Memetakan hasil ukur per view ke field item sesuai bentuk barang.
 * Bentuk menentukan field mana yang boleh terisi, bukan sebaliknya.
 */
export function resolveDimensions(shape: ShapeKind, views: ViewMeasurement[]): DimensionResult {
  if (views.length === 0) return rejected('Belum ada foto yang diukur.')
  if (views.some((view) => view.quality === 'rejected')) {
    return rejected('Ada foto yang tidak lolos kualitas. Ulangi pengukuran.')
  }

  if (shape === 'cylinder') {
    const front = viewFor(views, 'front')
    if (!front) return rejected('Foto depan tabung belum diukur.')
    if (!validSize(front.widthMm) || !validSize(front.heightMm)) {
      return rejected('Diameter atau tinggi tabung tidak masuk akal.')
    }
    return {
      diameterMm: rounded(front.widthMm),
      heightMm: rounded(front.heightMm),
      quality: front.quality,
      warnings: [],
    }
  }

  if (shape === 'sphere') {
    const front = viewFor(views, 'front')
    if (!front) return rejected('Foto bola belum diukur.')
    if (!validSize(front.widthMm) || !validSize(front.heightMm)) {
      return rejected('Diameter bola tidak masuk akal.')
    }
    return {
      diameterMm: rounded((front.widthMm + front.heightMm) / 2),
      quality: front.quality,
      warnings: [],
    }
  }

  const front = viewFor(views, 'front')
  const side = viewFor(views, 'side')
  if (!front || !side) return rejected('Kotak membutuhkan foto depan dan samping.')

  const result = combineViews(front, side)
  if (result.quality === 'rejected') return result

  if (shape === 'irregular') return { ...result, quality: 'estimate' }

  return result
}

/** Perkiraan CBM memakai kotak pembatas; bukan angka final untuk master produk. */
export function cbmPreviewM3(result: DimensionResult): number | null {
  if (result.quality === 'rejected') return null

  if (result.diameterMm && result.heightMm) {
    return (result.diameterMm * result.diameterMm * result.heightMm) / 1_000_000_000
  }

  if (result.diameterMm) {
    return result.diameterMm ** 3 / 1_000_000_000
  }

  if (result.lengthMm && result.widthMm && result.heightMm) {
    return (result.lengthMm * result.widthMm * result.heightMm) / 1_000_000_000
  }

  return null
}
