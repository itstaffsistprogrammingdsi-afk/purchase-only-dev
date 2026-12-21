import { quadIsConvex, segmentLengthPx, type Point } from './geometry.js'

export type PlacementStatus = 'pass' | 'warn' | 'fail'

export type PlacementCheck = {
  id: string
  status: PlacementStatus
  label: string
  detail?: string
}

export type PlacementAssessment = {
  checks: PlacementCheck[]
  blocking: boolean
}

export type PlacementPixels = {
  data: Uint8ClampedArray | Uint8Array | number[]
  width: number
  height: number
  channels?: 1 | 4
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

function sampleLuminance(pixels: PlacementPixels, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x > pixels.width - 1 || y > pixels.height - 1) return null
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const x1 = Math.min(pixels.width - 1, x0 + 1)
  const y1 = Math.min(pixels.height - 1, y0 + 1)
  const fx = x - x0
  const fy = y - y0
  const channels =
    pixels.channels ?? (pixels.data.length === pixels.width * pixels.height * 4 ? 4 : 1)
  const at = (px: number, py: number) => {
    const index = py * pixels.width + px
    if (channels === 4) {
      const offset = index * 4
      return (
        0.299 * Number(pixels.data[offset] ?? 0) +
        0.587 * Number(pixels.data[offset + 1] ?? 0) +
        0.114 * Number(pixels.data[offset + 2] ?? 0)
      )
    }
    return Number(pixels.data[index] ?? 0)
  }
  return (
    at(x0, y0) * (1 - fx) * (1 - fy) +
    at(x1, y0) * fx * (1 - fy) +
    at(x0, y1) * (1 - fx) * fy +
    at(x1, y1) * fx * fy
  )
}

type EdgeReading = {
  coverage: number
  polarity: number
  residual: number
  found: number
}

function inspectCardEdges(corners: Point[], pixels: PlacementPixels): EdgeReading[] {
  const points = corners.map((corner) => ({
    x: corner.x * pixels.width,
    y: corner.y * pixels.height,
  }))
  const samples = 18
  const offsets: number[] = [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3]
  const span = 1.25
  const strengthScale = 55
  const foundStrength = 0.35

  return points.map((start, edgeIndex) => {
    const end = points[(edgeIndex + 1) % 4]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = Math.hypot(dx, dy)
    if (!(length > 0)) return { coverage: 0, polarity: 0, residual: 99, found: 0 }
    const nx = -dy / length
    const ny = dx / length
    const samplesT: number[] = []
    const samplesOffset: number[] = []
    let positives = 0
    let negatives = 0
    let found = 0
    for (let sample = 1; sample <= samples; sample++) {
      const t = sample / (samples + 1)
      const px = start.x + dx * t
      const py = start.y + dy * t
      let bestStrength = 0
      let bestOffset = 0
      let bestSigned = 0
      for (const offset of offsets) {
        const inside = sampleLuminance(pixels, px + nx * (offset + span), py + ny * (offset + span))
        const outside = sampleLuminance(
          pixels,
          px + nx * (offset - span),
          py + ny * (offset - span)
        )
        if (inside === null || outside === null) continue
        const delta = inside - outside
        const strength = Math.min(1, Math.abs(delta) / strengthScale)
        if (strength > bestStrength) {
          bestStrength = strength
          bestOffset = offset
          bestSigned = delta
        }
      }
      if (bestStrength >= foundStrength) {
        found += 1
        if (bestSigned >= 0) positives += 1
        else negatives += 1
        samplesT.push(t)
        samplesOffset.push(bestOffset)
      }
    }
    if (found < 2) {
      return { coverage: found / samples, polarity: 0, residual: 99, found }
    }
    let meanT = 0
    let meanOffset = 0
    for (let index = 0; index < found; index++) {
      meanT += samplesT[index] / found
      meanOffset += samplesOffset[index] / found
    }
    let covariance = 0
    let variance = 0
    for (let index = 0; index < found; index++) {
      const dt = samplesT[index] - meanT
      covariance += dt * (samplesOffset[index] - meanOffset)
      variance += dt * dt
    }
    const slope = variance > 0 ? covariance / variance : 0
    let squaredResidual = 0
    for (let index = 0; index < found; index++) {
      const predicted = meanOffset + slope * (samplesT[index] - meanT)
      const diff = samplesOffset[index] - predicted
      squaredResidual += diff * diff
    }
    return {
      coverage: found / samples,
      polarity: Math.max(positives, negatives) / found,
      residual: Math.sqrt(squaredResidual / found),
      found,
    }
  })
}

export function assessCardQuadPlacement(input: {
  corners: Point[]
  cardAspect: number
  imageSize: { width: number; height: number }
  pixels?: PlacementPixels | null
}): PlacementAssessment {
  const { corners, imageSize } = input
  if (corners.length !== 4) {
    return {
      checks: [
        {
          id: 'complete',
          status: 'fail',
          label: 'Kartu terlihat utuh',
          detail: 'Tandai empat sudut kartu terlebih dahulu.',
        },
      ],
      blocking: true,
    }
  }

  const checks: PlacementCheck[] = []
  const convex = quadIsConvex(corners)
  const outsideMargin = corners.some(
    (corner) =>
      !Number.isFinite(corner.x) ||
      !Number.isFinite(corner.y) ||
      corner.x < 0.005 ||
      corner.y < 0.005 ||
      corner.x > 0.995 ||
      corner.y > 0.995
  )
  const xs = corners.map((corner) => corner.x)
  const cardWidthRatio = (Math.max(...xs) - Math.min(...xs)) / 1

  if (!convex || outsideMargin) {
    checks.push({
      id: 'complete',
      status: 'fail',
      label: 'Kartu terlihat utuh',
      detail:
        'Kartu terpotong atau sudutnya tidak berurutan. Foto ulang dengan kartu terlihat utuh.',
    })
  } else if (cardWidthRatio < 0.08) {
    checks.push({
      id: 'complete',
      status: 'fail',
      label: 'Kartu cukup besar',
      detail: 'Kartu terlalu kecil di foto. Dekatkan kamera lalu ambil ulang.',
    })
  } else if (cardWidthRatio < 0.15) {
    checks.push({
      id: 'complete',
      status: 'warn',
      label: 'Kartu cukup besar',
      detail: 'Kartu tampak kecil; hasil bisa kurang teliti. Dekatkan kamera bila bisa.',
    })
  } else {
    checks.push({ id: 'complete', status: 'pass', label: 'Kartu terlihat utuh & cukup besar' })
  }

  const pixelPoints = corners.map((corner) => ({
    x: corner.x * imageSize.width,
    y: corner.y * imageSize.height,
  }))
  const sideLengths = pixelPoints.map((point, index) =>
    segmentLengthPx({ start: point, end: pixelPoints[(index + 1) % 4] })
  )
  const lengthA = (sideLengths[0] + sideLengths[2]) / 2
  const lengthB = (sideLengths[1] + sideLengths[3]) / 2
  const ratio = Math.max(lengthA, lengthB) / Math.max(0.0001, Math.min(lengthA, lengthB))
  const targetAspect = Math.max(input.cardAspect, 1 / input.cardAspect)
  const aspectError = Math.abs(ratio - targetAspect) / targetAspect
  const perspectiveA =
    Math.max(sideLengths[0], sideLengths[2]) /
    Math.max(0.0001, Math.min(sideLengths[0], sideLengths[2]))
  const perspectiveB =
    Math.max(sideLengths[1], sideLengths[3]) /
    Math.max(0.0001, Math.min(sideLengths[1], sideLengths[3]))
  const maxPerspective = Math.max(perspectiveA, perspectiveB)
  const angles = corners.map((corner, index) =>
    cornerAngleDegrees(corners[(index + 3) % 4], corner, corners[(index + 1) % 4])
  )
  const minAngle = Math.min(...angles)
  const maxAngle = Math.max(...angles)

  if (
    !convex ||
    aspectError > 0.35 ||
    maxPerspective > 2.4 ||
    minAngle < 35 ||
    maxAngle > 145 ||
    !(lengthA > 0) ||
    !(lengthB > 0)
  ) {
    checks.push({
      id: 'shape',
      status: 'fail',
      label: 'Bentuk kartu lurus & wajar',
      detail:
        'Bentuk kartu terlalu miring/terdistorsi. Arahkan kamera lebih tegak lurus atau tandai ulang sudut kartu.',
    })
  } else if (aspectError > 0.16 || maxPerspective > 1.5 || minAngle < 55 || maxAngle > 125) {
    checks.push({
      id: 'shape',
      status: 'warn',
      label: 'Bentuk kartu lurus & wajar',
      detail: 'Kartu agak miring; hasil bisa kurang teliti. Arahkan kamera lebih tegak lurus.',
    })
  } else {
    checks.push({ id: 'shape', status: 'pass', label: 'Bentuk kartu lurus & wajar' })
  }

  if (input.pixels) {
    const readings = inspectCardEdges(corners, input.pixels)
    const averageCoverage = readings.reduce((sum, item) => sum + item.coverage, 0) / 4
    const minCoverage = Math.min(...readings.map((item) => item.coverage))
    const averagePolarity = readings.reduce((sum, item) => sum + item.polarity, 0) / 4
    const maxResidual = Math.max(...readings.map((item) => item.residual))
    if (
      averageCoverage < 0.45 ||
      minCoverage < 0.3 ||
      averagePolarity < 0.55 ||
      maxResidual > 2.2
    ) {
      checks.push({
        id: 'edges',
        status: 'fail',
        label: 'Sisi kartu lurus & jelas',
        detail:
          'Ada sisi kartu yang tidak terbaca lurus. Periksa/geser sudut kartu atau foto ulang.',
      })
    } else if (
      averageCoverage < 0.72 ||
      minCoverage < 0.55 ||
      averagePolarity < 0.68 ||
      maxResidual > 1.8
    ) {
      checks.push({
        id: 'edges',
        status: 'warn',
        label: 'Sisi kartu lurus & jelas',
        detail: 'Ada sisi kartu yang kurang jelas/lurus; periksa sudut kartu.',
      })
    } else {
      checks.push({ id: 'edges', status: 'pass', label: 'Sisi kartu lurus & jelas' })
    }
  }

  return {
    checks,
    blocking: checks.some((check) => check.status === 'fail'),
  }
}
