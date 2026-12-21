export type Point = { x: number; y: number }
export type LineSegment = { start: Point; end: Point }
export type ReferenceSide = 'long' | 'short'
export type Corners = [Point, Point, Point, Point]
export type Homography = number[]
export type BoxRect = { x: number; y: number; width: number; height: number }
export type Scale = { x: number; y: number }
export type MmSize = { widthMm: number; heightMm: number }
export type CardSize = { widthMm: number; heightMm: number }

type Matrix3 = [number, number, number, number, number, number, number, number, number]

const PIVOT_EPSILON = 1e-9
const DENOMINATOR_EPSILON = 1e-12

function solveLinear(matrix: number[][], values: number[]): number[] | null {
  const size = values.length
  const rows = matrix.map((row, index) => [...row, values[index]])

  for (let column = 0; column < size; column++) {
    let pivot = column
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) {
        pivot = row
      }
    }

    if (Math.abs(rows[pivot][column]) < PIVOT_EPSILON) return null

    ;[rows[column], rows[pivot]] = [rows[pivot], rows[column]]

    const divisor = rows[column][column]
    for (let index = column; index <= size; index++) {
      rows[column][index] /= divisor
    }

    for (let row = 0; row < size; row++) {
      if (row === column) continue
      const factor = rows[row][column]
      if (factor === 0) continue
      for (let index = column; index <= size; index++) {
        rows[row][index] -= factor * rows[column][index]
      }
    }
  }

  return rows.map((row) => row[size])
}

function multiply(left: Matrix3, right: Matrix3): Matrix3 {
  const result = new Array<number>(9).fill(0)
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      result[row * 3 + column] =
        left[row * 3] * right[column] +
        left[row * 3 + 1] * right[3 + column] +
        left[row * 3 + 2] * right[6 + column]
    }
  }
  return result as Matrix3
}

function invert(matrix: Matrix3): Matrix3 | null {
  const [a, b, c, d, e, f, g, h, i] = matrix
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)

  if (Math.abs(determinant) < DENOMINATOR_EPSILON) return null

  const scale = 1 / determinant
  return [
    (e * i - f * h) * scale,
    (c * h - b * i) * scale,
    (b * f - c * e) * scale,
    (f * g - d * i) * scale,
    (a * i - c * g) * scale,
    (c * d - a * f) * scale,
    (d * h - e * g) * scale,
    (b * g - a * h) * scale,
    (a * e - b * d) * scale,
  ]
}

function normalize(points: Point[]): { matrix: Matrix3; points: Point[] } | null {
  const count = points.length
  if (count === 0) return null

  let sumX = 0
  let sumY = 0
  for (const point of points) {
    sumX += point.x
    sumY += point.y
  }

  const centerX = sumX / count
  const centerY = sumY / count

  let distance = 0
  for (const point of points) {
    distance += Math.hypot(point.x - centerX, point.y - centerY)
  }
  distance /= count

  if (!(distance > DENOMINATOR_EPSILON)) return null

  const scale = Math.SQRT2 / distance
  return {
    matrix: [scale, 0, -scale * centerX, 0, scale, -scale * centerY, 0, 0, 1],
    points: points.map((point) => ({
      x: scale * (point.x - centerX),
      y: scale * (point.y - centerY),
    })),
  }
}

/**
 * Homografi dari empat pasangan titik (src → dst), diselesaikan dengan DLT
 * 8×8 setelah normalisasi koordinat agar stabil untuk piksel berukuran besar.
 * Mengembalikan null bila titik degenerate (collinear/berimpit).
 */
export function computeHomography(src: Point[], dst: Point[]): Homography | null {
  if (src.length !== 4 || dst.length !== 4) return null

  const source = normalize(src)
  const target = normalize(dst)
  if (!source || !target) return null

  const matrix: number[][] = []
  const values: number[] = []

  for (let index = 0; index < 4; index++) {
    const { x, y } = source.points[index]
    const { x: u, y: v } = target.points[index]

    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    values.push(u)
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    values.push(v)
  }

  const solution = solveLinear(matrix, values)
  if (!solution) return null

  const normalized: Matrix3 = [
    solution[0],
    solution[1],
    solution[2],
    solution[3],
    solution[4],
    solution[5],
    solution[6],
    solution[7],
    1,
  ]

  const inverseTarget = invert(target.matrix)
  if (!inverseTarget) return null

  const homography = multiply(inverseTarget, multiply(normalized, source.matrix))
  const denominator = homography[8]
  if (Math.abs(denominator) < DENOMINATOR_EPSILON) return null

  return homography.map((value) => value / denominator)
}

export function applyHomography(homography: Homography, point: Point): Point {
  const denominator = homography[6] * point.x + homography[7] * point.y + homography[8]
  if (Math.abs(denominator) < DENOMINATOR_EPSILON) {
    throw new Error('Titik terlalu jauh dari bidang acuan')
  }

  return {
    x: (homography[0] * point.x + homography[1] * point.y + homography[2]) / denominator,
    y: (homography[3] * point.x + homography[4] * point.y + homography[5]) / denominator,
  }
}

export function pixelToMm(homography: Homography, point: Point): Point {
  return applyHomography(homography, point)
}

export function distanceMm(homography: Homography, start: Point, end: Point): number {
  const from = applyHomography(homography, start)
  const to = applyHomography(homography, end)
  const distance = Math.hypot(to.x - from.x, to.y - from.y)

  if (!Number.isFinite(distance) || distance <= 0) {
    throw new Error('Pilih dua titik ukur yang berbeda')
  }

  return distance
}

/** Sudut kartu dalam urutan kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. */
export function referenceCorners(widthMm: number, heightMm: number): Corners {
  return [
    { x: 0, y: 0 },
    { x: widthMm, y: 0 },
    { x: widthMm, y: heightMm },
    { x: 0, y: heightMm },
  ]
}

export function quadAreaPx(points: Point[]): number {
  if (points.length < 3) return 0

  let area = 0
  for (let index = 0; index < points.length; index++) {
    const current = points[index]
    const next = points[(index + 1) % points.length]
    area += current.x * next.y - next.x * current.y
  }

  return Math.abs(area) / 2
}

export function quadIsConvex(points: Point[]): boolean {
  if (points.length !== 4) return false

  const signs: number[] = []
  for (let index = 0; index < 4; index++) {
    const current = points[index]
    const next = points[(index + 1) % 4]
    const following = points[(index + 2) % 4]
    const cross =
      (next.x - current.x) * (following.y - next.y) - (next.y - current.y) * (following.x - next.x)

    if (Math.abs(cross) < DENOMINATOR_EPSILON) return false
    signs.push(Math.sign(cross))
  }

  return signs.every((sign) => sign === signs[0])
}

export function boundingBoxMm(homography: Homography, points: Point[]) {
  if (points.length === 0) return { widthMm: 0, heightMm: 0 }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY

  for (const point of points) {
    const mapped = applyHomography(homography, point)
    minX = Math.min(minX, mapped.x)
    minY = Math.min(minY, mapped.y)
    maxX = Math.max(maxX, mapped.x)
    maxY = Math.max(maxY, mapped.y)
  }

  return { widthMm: maxX - minX, heightMm: maxY - minY }
}

function validLength(value: number) {
  return Number.isFinite(value) && value > 0
}

/**
 * Skala mm per piksel untuk mode cepat. Sisi panjang kartu selalu dipetakan ke
 * sumbu panjang kotak, sehingga kartu portrait/landscape terdeteksi otomatis
 * dari rasio kotak.
 */
export function scaleFromReferenceBox(boxPx: BoxRect, cardMm: CardSize): Scale | null {
  if (!validLength(boxPx.width) || !validLength(boxPx.height)) return null
  if (!validLength(cardMm.widthMm) || !validLength(cardMm.heightMm)) return null

  const longSide = Math.max(cardMm.widthMm, cardMm.heightMm)
  const shortSide = Math.min(cardMm.widthMm, cardMm.heightMm)
  const landscape = boxPx.width >= boxPx.height

  const horizontalMm = landscape ? longSide : shortSide
  const verticalMm = landscape ? shortSide : longSide

  const scale = {
    x: horizontalMm / boxPx.width,
    y: verticalMm / boxPx.height,
  }

  if (!validLength(scale.x) || !validLength(scale.y)) return null
  return scale
}

/** Ukuran mm sebuah kotak barang memakai skala per sumbu dari kartu. */
export function sizeFromBoxMm(scale: Scale, boxPx: BoxRect): MmSize | null {
  if (!validLength(scale.x) || !validLength(scale.y)) return null
  if (!validLength(boxPx.width) || !validLength(boxPx.height)) return null

  const widthMm = boxPx.width * scale.x
  const heightMm = boxPx.height * scale.y
  if (!validLength(widthMm) || !validLength(heightMm)) return null

  return { widthMm, heightMm }
}

/** Selisih relatif skala X dan Y; dipakai untuk menilai kemiringan foto. */
export function scaleMismatch(scale: Scale): number {
  const largest = Math.max(scale.x, scale.y)
  if (!validLength(largest)) return 1
  return Math.abs(scale.x - scale.y) / largest
}

export function segmentLengthPx(line: LineSegment): number {
  return Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y)
}

/**
 * Kartu diposisikan potret: sumbu panjang kartu tegak, sumbu pendek mendatar.
 * Garis acuan yang lebih vertikal memakai sisi panjang; yang lebih mendatar
 * memakai sisi pendek.
 */
export function referenceSideForLine(line: LineSegment): ReferenceSide {
  const dx = Math.abs(line.end.x - line.start.x)
  const dy = Math.abs(line.end.y - line.start.y)
  return dy >= dx ? 'long' : 'short'
}

export function referenceSideMm(card: CardSize, side: ReferenceSide): number {
  const longSide = Math.max(card.widthMm, card.heightMm)
  const shortSide = Math.min(card.widthMm, card.heightMm)
  return side === 'long' ? longSide : shortSide
}

/**
 * Menentukan sisi acuan dari quad kartu yang sudah terurut: jika rata-rata
 * sisi mendatar lebih panjang, sisi atas adalah sisi panjang; sebaliknya sisi
 * atas adalah sisi pendek. Dipakai bersama oleh deteksi kartu dan mode presisi
 * agar orientasi kartu potret/mendatar selalu konsisten.
 */
export function referenceSideForQuad(quad: Point[]): ReferenceSide {
  if (quad.length !== 4) return 'long'
  const horizontal =
    (segmentLengthPx({ start: quad[0], end: quad[1] }) +
      segmentLengthPx({ start: quad[3], end: quad[2] })) /
    2
  const vertical =
    (segmentLengthPx({ start: quad[0], end: quad[3] }) +
      segmentLengthPx({ start: quad[1], end: quad[2] })) /
    2
  return horizontal >= vertical ? 'long' : 'short'
}

/**
 * Memetakan empat sudut kartu ke bidang mm dengan sisi panjang kartu mengikuti
 * sumbu yang lebih panjang di foto. Kartu potret maupun mendatar sama-sama
 * menghasilkan skala yang benar.
 */
export function referenceCornersForQuad(quad: Point[], card: CardSize): Corners {
  const longSide = Math.max(card.widthMm, card.heightMm)
  const shortSide = Math.min(card.widthMm, card.heightMm)
  return referenceSideForQuad(quad) === 'long'
    ? referenceCorners(longSide, shortSide)
    : referenceCorners(shortSide, longSide)
}

/**
 * Rasio panjang garis barang terhadap garis acuan pada kartu. Dipakai oleh
 * alur garis cepat sebagai estimasi; tidak melakukan koreksi perspektif.
 */
export function measureLineMm(input: {
  cardLine: LineSegment
  objectLine: LineSegment
  card: CardSize
  referenceSide?: ReferenceSide
}): { lengthMm: number; referenceSide: ReferenceSide; scaleMmPerPx: number } | null {
  if (!validLength(input.card.widthMm) || !validLength(input.card.heightMm)) {
    return null
  }

  const cardLength = segmentLengthPx(input.cardLine)
  const objectLength = segmentLengthPx(input.objectLine)
  if (!validLength(cardLength) || !validLength(objectLength)) return null

  const referenceSide = input.referenceSide ?? referenceSideForLine(input.cardLine)
  const referenceMm = referenceSideMm(input.card, referenceSide)
  if (!validLength(referenceMm)) return null

  const scaleMmPerPx = referenceMm / cardLength
  const lengthMm = objectLength * scaleMmPerPx
  if (!validLength(lengthMm)) return null

  return { lengthMm, referenceSide, scaleMmPerPx }
}
