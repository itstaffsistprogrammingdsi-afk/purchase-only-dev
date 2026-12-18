import { quadAreaPx, quadIsConvex, segmentLengthPx, type Point } from './geometry.js'
import { assessImageQuality } from './quality.js'

export type ImagePixels = {
  data: Uint8ClampedArray | Uint8Array | number[]
  width: number
  height: number
  channels?: 1 | 4
}

export type CardDetectionResult = {
  corners: [Point, Point, Point, Point]
  confidence: number
  score: number
  aspectError: number
}

const DEFAULT_CARD_ASPECT = 85.6 / 53.98
const THETA_BINS = 90 // 2 derajat per bin, 0..pi
const THETA_STEP = Math.PI / THETA_BINS
const THETA_COS = Array.from({ length: THETA_BINS }, (_, bin) => Math.cos(bin * THETA_STEP))
const THETA_SIN = Array.from({ length: THETA_BINS }, (_, bin) => Math.sin(bin * THETA_STEP))

type Line = { theta: number; rho: number; votes: number }
type Candidate = { corners: Point[]; score: number; aspectError: number }

function grayscale(
  data: ImagePixels['data'],
  width: number,
  height: number,
  channels: 1 | 4
): Float32Array {
  const gray = new Float32Array(width * height)
  if (channels === 1) {
    for (let index = 0; index < gray.length; index++) gray[index] = Number(data[index] ?? 0)
    return gray
  }
  for (let index = 0; index < gray.length; index++) {
    const offset = index * 4
    gray[index] =
      0.299 * Number(data[offset] ?? 0) +
      0.587 * Number(data[offset + 1] ?? 0) +
      0.114 * Number(data[offset + 2] ?? 0)
  }
  return gray
}

function blur3x3(source: Float32Array, width: number, height: number) {
  const temp = new Float32Array(width * height)
  const output = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      const left = source[row + Math.max(0, x - 1)]
      const center = source[row + x]
      const right = source[row + Math.min(width - 1, x + 1)]
      temp[row + x] = (left + center + right) / 3
    }
  }
  for (let y = 0; y < height; y++) {
    const up = Math.max(0, y - 1) * width
    const row = y * width
    const down = Math.min(height - 1, y + 1) * width
    for (let x = 0; x < width; x++) {
      output[row + x] = (temp[up + x] + temp[row + x] + temp[down + x]) / 3
    }
  }
  return output
}

function intersection(a: Line, b: Line): Point | null {
  const delta = Math.sin(b.theta - a.theta)
  if (Math.abs(delta) < 0.09) return null
  const sinA = Math.sin(a.theta)
  const cosA = Math.cos(a.theta)
  const sinB = Math.sin(b.theta)
  const cosB = Math.cos(b.theta)
  const x = (a.rho * sinB - b.rho * sinA) / delta
  const y = (cosA * b.rho - cosB * a.rho) / delta
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x, y }
}

function angleDistance(a: number, b: number) {
  let diff = Math.abs(a - b) % Math.PI
  if (diff > Math.PI / 2) diff = Math.PI - diff
  return diff
}

function orderCorners(points: Point[]): Point[] {
  const center = points.reduce(
    (acc, point) => ({ x: acc.x + point.x / points.length, y: acc.y + point.y / points.length }),
    { x: 0, y: 0 }
  )
  return [...points].sort(
    (left, right) =>
      Math.atan2(left.y - center.y, left.x - center.x) -
      Math.atan2(right.y - center.y, right.x - center.x)
  )
}

function cornerAngleDegrees(prev: Point, current: Point, next: Point) {
  const ax = prev.x - current.x
  const ay = prev.y - current.y
  const bx = next.x - current.x
  const by = next.y - current.y
  const denom = Math.hypot(ax, ay) * Math.hypot(bx, by)
  if (!(denom > 0)) return 0
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / denom))
  return (Math.acos(cos) * 180) / Math.PI
}

function quadDistance(left: Point[], right: Point[]) {
  let total = 0
  for (let index = 0; index < 4; index++) {
    total += Math.hypot(left[index].x - right[index].x, left[index].y - right[index].y)
  }
  return total / 4
}

function bboxOverlapRatio(left: Point[], right: Point[]) {
  const bounds = (points: Point[]) => {
    const xs = points.map((point) => point.x)
    const ys = points.map((point) => point.y)
    return {
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    }
  }
  const a = bounds(left)
  const b = bounds(right)
  const width = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX))
  const height = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY))
  const areaA = Math.max(0, a.maxX - a.minX) * Math.max(0, a.maxY - a.minY)
  const areaB = Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxY - b.minY)
  return (width * height) / Math.max(1, Math.min(areaA, areaB))
}

export function detectCardQuad(
  input: ImagePixels & { cardAspect?: number; maxCornerDistance?: number; skipQuality?: boolean }
): CardDetectionResult | null {
  const { width, height } = input
  if (!(width >= 24) || !(height >= 24)) return null
  const channels = input.channels ?? (input.data.length === width * height * 4 ? 4 : 1)
  if (input.data.length < width * height * (channels === 4 ? 4 : 1)) return null
  if (!input.skipQuality) {
    const quality = assessImageQuality({ data: input.data, width, height, channels })
    if (quality.quality === 'rejected') return null
  }

  const gray = blur3x3(grayscale(input.data, width, height, channels), width, height)
  const size = width * height
  const gx = new Float32Array(size)
  const gy = new Float32Array(size)
  const mag = new Float32Array(size)
  const histogram = new Uint32Array(1025)
  let magnitudeCount = 0
  let maxMag = 1

  for (let y = 1; y < height - 1; y++) {
    const row = y * width
    for (let x = 1; x < width - 1; x++) {
      const i = row + x
      const gxv =
        gray[i - width + 1] +
        2 * gray[i + 1] +
        gray[i + width + 1] -
        (gray[i - width - 1] + 2 * gray[i - 1] + gray[i + width - 1])
      const gyv =
        gray[i + width - 1] +
        2 * gray[i + width] +
        gray[i + width + 1] -
        (gray[i - width - 1] + 2 * gray[i - width] + gray[i - width + 1])
      gx[i] = gxv
      gy[i] = gyv
      const value = Math.sqrt(gxv * gxv + gyv * gyv)
      mag[i] = value
      if ((x + y) % 2 === 0 && value > 4) {
        magnitudeCount += 1
        histogram[Math.min(1024, Math.floor(value))] += 1
        if (value > maxMag) maxMag = value
      }
    }
  }

  if (magnitudeCount < 40) return null
  const targetIndex = Math.floor(magnitudeCount * 0.35)
  let runningCount = 0
  let percentile = 22
  for (let bin = 0; bin <= 1024; bin++) {
    runningCount += histogram[bin]
    if (runningCount > targetIndex) {
      percentile = bin
      break
    }
  }
  const threshold = Math.max(22, percentile * 0.45)
  const diag = Math.hypot(width, height)
  const centerX = width / 2
  const centerY = height / 2
  const rhoStep = 1.5
  const rhoCount = Math.ceil((diag * 2) / rhoStep) + 1
  const accumulator = new Float32Array(THETA_BINS * rhoCount)

  let edgeCount = 0
  for (let y = 2; y < height - 2; y++) {
    const row = y * width
    for (let x = 2; x < width - 2; x++) {
      const i = row + x
      const value = mag[i]
      if (value < threshold) continue
      const unitX = gx[i] / value
      const unitY = gy[i] / value
      const forward = mag[Math.round(y + unitY) * width + Math.round(x + unitX)]
      const backward = mag[Math.round(y - unitY) * width + Math.round(x - unitX)]
      if (value < forward || value < backward) continue
      edgeCount += 1

      let theta = Math.atan2(gy[i], gx[i])
      if (theta < 0) theta += Math.PI
      if (theta >= Math.PI) theta -= Math.PI
      const baseBin = Math.round(theta / THETA_STEP)
      const weight = 1 + Math.min(1, value / maxMag) * 0.5
      const localX = x - centerX
      const localY = y - centerY
      for (let offset = -2; offset <= 2; offset++) {
        let sampleBin = (baseBin + offset) % THETA_BINS
        if (sampleBin < 0) sampleBin += THETA_BINS
        const rho = localX * THETA_COS[sampleBin] + localY * THETA_SIN[sampleBin]
        const rhoBin = Math.round((rho + diag) / rhoStep)
        if (rhoBin < 0 || rhoBin >= rhoCount) continue
        const falloff = offset === 0 ? 1 : Math.abs(offset) === 1 ? 0.55 : 0.25
        accumulator[sampleBin * rhoCount + rhoBin] += weight * falloff
      }
    }
  }
  if (edgeCount < 45) return null

  const minDim = Math.min(width, height)
  const minVotes = Math.max(12, minDim * 0.03)
  const mirrorRho = (value: number) =>
    Math.max(0, Math.min(rhoCount - 1, Math.round((2 * diag) / rhoStep - value)))
  const smoothed = new Float32Array(accumulator.length)
  for (let bin = 0; bin < THETA_BINS; bin++) {
    for (let rhoBin = 0; rhoBin < rhoCount; rhoBin++) {
      let total = 0
      for (let db = -1; db <= 1; db++) {
        let sampleBin = bin + db
        let flip = false
        if (sampleBin < 0) {
          sampleBin += THETA_BINS
          flip = true
        } else if (sampleBin >= THETA_BINS) {
          sampleBin -= THETA_BINS
          flip = true
        }
        for (let dr = -1; dr <= 1; dr++) {
          const rawRhoBin = rhoBin + dr
          if (rawRhoBin < 0 || rawRhoBin >= rhoCount) continue
          const sampleRhoBin = flip ? mirrorRho(rawRhoBin) : rawRhoBin
          const weight = db === 0 && dr === 0 ? 1 : db === 0 || dr === 0 ? 0.6 : 0.35
          total += accumulator[sampleBin * rhoCount + sampleRhoBin] * weight
        }
      }
      smoothed[bin * rhoCount + rhoBin] = total
    }
  }
  const peaks: { bin: number; rhoBin: number; votes: number }[] = []
  for (let bin = 0; bin < THETA_BINS; bin++) {
    const offset = bin * rhoCount
    for (let rhoBin = 0; rhoBin < rhoCount; rhoBin++) {
      const votes = smoothed[offset + rhoBin]
      if (votes >= minVotes) peaks.push({ bin, rhoBin, votes })
    }
  }
  if (peaks.length < 4) return null
  const lineChord = (theta: number) => {
    const sinAbs = Math.abs(Math.sin(theta))
    const cosAbs = Math.abs(Math.cos(theta))
    const horizontalSpan = sinAbs > 1e-6 ? width / sinAbs : Number.POSITIVE_INFINITY
    const verticalSpan = cosAbs > 1e-6 ? height / cosAbs : Number.POSITIVE_INFINITY
    return Math.max(1, Math.min(horizontalSpan, verticalSpan))
  }
  const peakScore = (peak: { bin: number; votes: number }) =>
    peak.votes / Math.sqrt(lineChord(peak.bin * THETA_STEP))
  peaks.sort((left, right) => peakScore(right) - peakScore(left))

  const lines: Line[] = []
  const cellCounts = new Map<string, number>()
  const lineCenteredRho = new Map<Line, number>()
  for (const peak of peaks) {
    let theta = peak.bin * THETA_STEP
    let centeredRho = peak.rhoBin * rhoStep - diag
    if (theta > Math.PI - 0.06) {
      theta -= Math.PI
      centeredRho = -centeredRho
    }
    const duplicate = lines.some((line) => {
      const existingCentered = lineCenteredRho.get(line) ?? 0
      return (
        angleDistance(line.theta, theta) < 0.07 &&
        Math.abs(existingCentered - centeredRho) < Math.max(6, minDim * 0.012)
      )
    })
    if (duplicate) continue
    const cosTheta = Math.cos(theta)
    const sinTheta = Math.sin(theta)
    const anchorX = centerX + centeredRho * cosTheta
    const anchorY = centerY + centeredRho * sinTheta
    const sector = ((Math.round(theta / (Math.PI / 12)) % 12) + 12) % 12
    const col = Math.max(0, Math.min(15, Math.floor((anchorX / width) * 16)))
    const row = Math.max(0, Math.min(15, Math.floor((anchorY / height) * 16)))
    const key = `${sector}:${col}:${row}`
    const count = cellCounts.get(key) ?? 0
    if (count >= 2) continue
    cellCounts.set(key, count + 1)
    const rho = centeredRho + centerX * cosTheta + centerY * sinTheta
    const line: Line = { theta, rho, votes: peak.votes }
    lines.push(line)
    lineCenteredRho.set(line, centeredRho)
    if (lines.length >= 64) break
  }
  if (lines.length < 4) return null

  const parallel: boolean[][] = Array.from({ length: lines.length }, () =>
    Array.from({ length: lines.length }, () => false)
  )
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const close = angleDistance(lines[i].theta, lines[j].theta) < 0.62
      parallel[i][j] = close
      parallel[j][i] = close
    }
  }
  const intersections: (Point | null)[][] = Array.from({ length: lines.length }, () =>
    Array.from({ length: lines.length }, () => null)
  )
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const point = intersection(lines[i], lines[j])
      if (
        point &&
        point.x > -width * 0.35 &&
        point.x < width * 1.35 &&
        point.y > -height * 0.35 &&
        point.y < height * 1.35
      ) {
        intersections[i][j] = point
        intersections[j][i] = point
      }
    }
  }

  const targetAspect = Math.max(
    input.cardAspect ?? DEFAULT_CARD_ASPECT,
    1 / (input.cardAspect ?? DEFAULT_CARD_ASPECT)
  )
  const margin = Math.max(1.5, minDim * 0.012)
  const candidates: Candidate[] = []

  function pointInsideQuad(points: Point[], x: number, y: number) {
    let positive = false
    let negative = false
    for (let index = 0; index < 4; index++) {
      const current = points[index]
      const next = points[(index + 1) % 4]
      const cross = (next.x - current.x) * (y - current.y) - (next.y - current.y) * (x - current.x)
      if (cross > 0) positive = true
      else if (cross < 0) negative = true
      if (positive && negative) return false
    }
    return true
  }

  function sampleAppearance(corners: Point[]) {
    let count = 0
    let lumTotal = 0
    let brightCount = 0
    let satTotal = 0
    const columns = 11
    const rows = 7
    for (let row = 1; row < rows; row++) {
      const v = row / rows
      for (let column = 1; column < columns; column++) {
        const u = column / columns
        const topX = corners[0].x + (corners[1].x - corners[0].x) * u
        const topY = corners[0].y + (corners[1].y - corners[0].y) * u
        const bottomX = corners[3].x + (corners[2].x - corners[3].x) * u
        const bottomY = corners[3].y + (corners[2].y - corners[3].y) * u
        const px = Math.round(topX + (bottomX - topX) * v)
        const py = Math.round(topY + (bottomY - topY) * v)
        if (px < 0 || py < 0 || px >= width || py >= height) continue
        if (!pointInsideQuad(corners, px, py)) continue
        const index = py * width + px
        const luminance = gray[index]
        lumTotal += luminance
        if (luminance >= 110) brightCount += 1
        if (channels === 4) {
          const offset = index * 4
          const red = Number(input.data[offset] ?? 0)
          const green = Number(input.data[offset + 1] ?? 0)
          const blue = Number(input.data[offset + 2] ?? 0)
          const maximum = Math.max(red, green, blue)
          satTotal += maximum > 0 ? (maximum - Math.min(red, green, blue)) / maximum : 0
        }
        count += 1
      }
    }
    if (count < 20) return null
    return {
      meanLuminance: lumTotal / count,
      brightFraction: brightCount / count,
      meanSaturation: channels === 4 ? satTotal / count : 0,
    }
  }

  function consider(cornersInput: Point[]) {
    const corners = orderCorners(cornersInput)
    for (const point of corners) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.x < margin ||
        point.y < margin ||
        point.x > width - 1 - margin ||
        point.y > height - 1 - margin
      ) {
        return
      }
    }
    if (!quadIsConvex(corners)) return
    const xs = corners.map((point) => point.x)
    const cardWidthRatio = (Math.max(...xs) - Math.min(...xs)) / width
    if (cardWidthRatio < 0.15 || cardWidthRatio > 0.95) return
    const area = quadAreaPx(corners)
    const areaRatio = area / (width * height)
    if (areaRatio < 0.012 || areaRatio > 0.5) return

    const sideLengths = corners.map((corner, index) =>
      segmentLengthPx({ start: corner, end: corners[(index + 1) % 4] })
    )
    for (const sideLength of sideLengths) {
      if (sideLength < minDim * 0.09) return
    }

    const lengthA = (sideLengths[0] + sideLengths[2]) / 2
    const lengthB = (sideLengths[1] + sideLengths[3]) / 2
    const ratio = Math.max(lengthA, lengthB) / Math.max(0.0001, Math.min(lengthA, lengthB))
    const aspectError = Math.abs(ratio - targetAspect) / targetAspect
    if (aspectError > 0.25) return

    const perspectiveA =
      Math.max(sideLengths[0], sideLengths[2]) /
      Math.max(0.0001, Math.min(sideLengths[0], sideLengths[2]))
    const perspectiveB =
      Math.max(sideLengths[1], sideLengths[3]) /
      Math.max(0.0001, Math.min(sideLengths[1], sideLengths[3]))
    if (perspectiveA > 2.3 || perspectiveB > 2.3) return

    for (let index = 0; index < 4; index++) {
      const angle = cornerAngleDegrees(
        corners[(index + 3) % 4],
        corners[index],
        corners[(index + 1) % 4]
      )
      if (angle < 42 || angle > 138) return
    }

    let minEdge = Number.POSITIVE_INFINITY
    const edgeScores: number[] = []
    const samples = 18
    for (let edge = 0; edge < 4; edge++) {
      const start = corners[edge]
      const end = corners[(edge + 1) % 4]
      const dx = end.x - start.x
      const dy = end.y - start.y
      const length = Math.hypot(dx, dy)
      if (!(length > 0)) return
      const nx = -dy / length
      const ny = dx / length
      let total = 0
      let strongSamples = 0
      for (let sample = 1; sample <= samples; sample++) {
        const t = sample / (samples + 1)
        const px = Math.round(start.x + dx * t)
        const py = Math.round(start.y + dy * t)
        let best = 0
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const sx = px + ox
            const sy = py + oy
            if (sx < 1 || sy < 1 || sx >= width - 1 || sy >= height - 1) continue
            const index = sy * width + sx
            const value = mag[index]
            if (!(value > 0)) continue
            const alignment = Math.abs((gx[index] * nx + gy[index] * ny) / value)
            const strength = Math.min(1, value / (threshold * 2.2))
            const weighted = alignment * strength
            if (weighted > best) best = weighted
          }
        }
        total += best
        if (best >= 0.42) strongSamples += 1
      }
      const score = total / samples
      if (score < 0.62 || strongSamples < 14) return
      if (score < minEdge) minEdge = score
      edgeScores.push(score)
    }
    const averageEdge = edgeScores.reduce((sum, value) => sum + value, 0) / edgeScores.length
    if (averageEdge < 0.72) return

    const appearance = sampleAppearance(corners)
    if (!appearance) return
    if (appearance.meanLuminance < 100 || appearance.brightFraction < 0.65) return
    if (appearance.meanSaturation > 0.42) return

    const perspectivePenalty = Math.min(1, (Math.max(perspectiveA, perspectiveB) - 1) / 1.3)
    const luminanceScore = Math.min(1, (appearance.meanLuminance - 70) / 80)
    const saturationScore = 1 - Math.min(1, appearance.meanSaturation / 0.5)
    const score =
      0.62 * averageEdge +
      0.14 * minEdge +
      0.12 * (1 - Math.min(1, aspectError / 0.25)) +
      0.07 * (1 - perspectivePenalty) +
      0.035 * luminanceScore +
      0.015 * saturationScore
    if (score < 0.62) return
    candidates.push({ corners, score, aspectError })
  }
  function considerIfValid(
    first: Point | null,
    second: Point | null,
    third: Point | null,
    fourth: Point | null
  ) {
    if (!first || !second || !third || !fourth) return
    consider([first, second, third, fourth])
  }

  for (let a = 0; a < lines.length - 3; a++) {
    for (let b = a + 1; b < lines.length - 2; b++) {
      for (let c = b + 1; c < lines.length - 1; c++) {
        for (let d = c + 1; d < lines.length; d++) {
          if (parallel[a][b] && parallel[c][d]) {
            considerIfValid(
              intersections[a][c],
              intersections[a][d],
              intersections[b][d],
              intersections[b][c]
            )
          }
          if (parallel[a][c] && parallel[b][d]) {
            considerIfValid(
              intersections[a][b],
              intersections[a][d],
              intersections[c][d],
              intersections[c][b]
            )
          }
          if (parallel[a][d] && parallel[b][c]) {
            considerIfValid(
              intersections[a][b],
              intersections[a][c],
              intersections[d][c],
              intersections[d][b]
            )
          }
        }
      }
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((left, right) => right.score - left.score)
  const topScore = candidates[0].score
  let best = candidates[0]
  for (let index = 1; index < candidates.length; index++) {
    const candidate = candidates[index]
    if (candidate.score < topScore - 0.01) break
    if (bboxOverlapRatio(candidate.corners, best.corners) < 0.6) continue
    if (quadAreaPx(candidate.corners) > quadAreaPx(best.corners)) best = candidate
  }
  const diagonal = Math.hypot(width, height)
  const rival = candidates.find(
    (candidate) =>
      candidate !== best &&
      quadDistance(candidate.corners, best.corners) > diagonal * 0.07 &&
      bboxOverlapRatio(candidate.corners, best.corners) < 0.5
  )
  if (rival && rival.score >= best.score - 0.08) return null

  const refined = refineQuadCorners(best.corners, {
    width,
    height,
    gx,
    gy,
    mag,
    threshold,
    minDim,
  })
  const finalCorners = refined ?? best.corners
  const normalized = finalCorners.map((point) => ({
    x: Math.max(0, Math.min(1, point.x / width)),
    y: Math.max(0, Math.min(1, point.y / height)),
  })) as [Point, Point, Point, Point]
  return {
    corners: normalized,
    confidence: Math.max(0, Math.min(1, best.score)),
    score: best.score,
    aspectError: best.aspectError,
  }
}

function fitLineFromPoints(points: { x: number; y: number; weight: number }[]): Line | null {
  if (points.length < 8) return null
  let fit = fitWeightedLine(points)
  if (!fit) return null
  const refinedPoints = points.filter(
    (point) => Math.abs(point.x * fit!.nx + point.y * fit!.ny - fit!.rho) <= 1.25
  )
  if (refinedPoints.length >= 8) fit = fitWeightedLine(refinedPoints) ?? fit
  const normalized: Line = {
    theta: Math.atan2(fit.ny, fit.nx),
    rho: fit.rho,
    votes: refinedPoints.length,
  }
  if (normalized.theta < 0) normalized.theta += Math.PI
  if (normalized.theta >= Math.PI) normalized.theta -= Math.PI
  const nx = Math.cos(normalized.theta)
  const ny = Math.sin(normalized.theta)
  normalized.rho = fit.cx * nx + fit.cy * ny
  return normalized
}

function fitWeightedLine(points: { x: number; y: number; weight: number }[]) {
  let weightSum = 0
  let cx = 0
  let cy = 0
  for (const point of points) {
    weightSum += point.weight
    cx += point.x * point.weight
    cy += point.y * point.weight
  }
  if (!(weightSum > 0)) return null
  cx /= weightSum
  cy /= weightSum
  let xx = 0
  let xy = 0
  let yy = 0
  for (const point of points) {
    const dx = point.x - cx
    const dy = point.y - cy
    xx += dx * dx * point.weight
    xy += dx * dy * point.weight
    yy += dy * dy * point.weight
  }
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy)
  const nx = -Math.sin(angle)
  const ny = Math.cos(angle)
  return { cx, cy, nx, ny, rho: cx * nx + cy * ny }
}

function refineQuadCorners(
  corners: Point[],
  data: {
    width: number
    height: number
    gx: Float32Array
    gy: Float32Array
    mag: Float32Array
    threshold: number
    minDim: number
  }
): Point[] | null {
  const { width, height, gx, gy, mag, threshold, minDim } = data
  const band = Math.max(1.75, minDim * 0.004)
  const edges = corners.map((start, index) => {
    const end = corners[(index + 1) % 4]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = Math.hypot(dx, dy)
    const nx = -dy / Math.max(0.0001, length)
    const ny = dx / Math.max(0.0001, length)
    return {
      start,
      dx,
      dy,
      length,
      nx,
      ny,
      rho: start.x * nx + start.y * ny,
      lengthSq: length * length,
      points: [] as { x: number; y: number; weight: number }[],
    }
  })
  const minEdgeMagnitude = Math.max(18, threshold * 0.5)
  for (let y = 2; y < height - 2; y++) {
    const row = y * width
    for (let x = 2; x < width - 2; x++) {
      const index = row + x
      const value = mag[index]
      if (value < minEdgeMagnitude) continue
      const unitX = gx[index] / value
      const unitY = gy[index] / value
      const forward = mag[Math.round(y + unitY) * width + Math.round(x + unitX)]
      const backward = mag[Math.round(y - unitY) * width + Math.round(x - unitX)]
      if (value < forward || value < backward) continue
      let bestEdge: (typeof edges)[number] | null = null
      let bestDistance = band
      for (const edge of edges) {
        const projection =
          ((x - edge.start.x) * edge.dx + (y - edge.start.y) * edge.dy) / edge.lengthSq
        if (projection < 0.04 || projection > 0.96) continue
        const distance = Math.abs(x * edge.nx + y * edge.ny - edge.rho)
        if (distance > bestDistance) continue
        const alignment = Math.abs(gx[index] * edge.nx + gy[index] * edge.ny) / value
        if (alignment < 0.78) continue
        bestEdge = edge
        bestDistance = distance
      }
      if (!bestEdge) continue
      bestEdge.points.push({
        x,
        y,
        weight: Math.min(value, threshold * 4) * 0.01,
      })
    }
  }
  const lines = edges.map((edge) => fitLineFromPoints(edge.points))
  if (lines.some((line) => !line)) return null
  const refinedCorners: Point[] = []
  for (let index = 0; index < 4; index++) {
    const point = intersection(lines[(index + 3) % 4]!, lines[index]!)
    if (!point) return null
    if (
      point.x < 1 ||
      point.y < 1 ||
      point.x > width - 2 ||
      point.y > height - 2 ||
      Math.hypot(point.x - corners[index].x, point.y - corners[index].y) >
        Math.max(4, minDim * 0.04)
    ) {
      return null
    }
    refinedCorners.push(point)
  }
  if (!quadIsConvex(refinedCorners)) return null
  const beforeArea = quadAreaPx(corners)
  const afterArea = quadAreaPx(refinedCorners)
  if (!(beforeArea > 0) || Math.abs(afterArea - beforeArea) / beforeArea > 0.2) return null
  return refinedCorners
}
