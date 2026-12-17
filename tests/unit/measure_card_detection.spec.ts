import { test } from '@japa/runner'
import { detectCardQuad, type ImagePixels } from '../../shared/measure/card_detection.js'
import {
  computeHomography,
  distanceMm,
  referenceCorners,
  type Point,
} from '../../shared/measure/geometry.js'
import { assessImageQuality } from '../../shared/measure/quality.js'

type Painter = (x: number, y: number) => number

function makeImage(width: number, height: number, painter: Painter): ImagePixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = Math.max(0, Math.min(255, Math.round(painter(x, y))))
      const offset = (y * width + x) * 4
      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }
  return { data, width, height, channels: 4 }
}

function insidePolygon(x: number, y: number, points: { x: number; y: number }[]) {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x
    const yi = points[i].y
    const xj = points[j].x
    const yj = points[j].y
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function rectangle(x0: number, y0: number, x1: number, y1: number) {
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ]
}

function downscaleNearest(image: ImagePixels, maxSide: number): ImagePixels {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.min(image.width - 1, Math.round((x + 0.5) / scale - 0.5))
      const sy = Math.min(image.height - 1, Math.round((y + 0.5) / scale - 0.5))
      const source = (sy * image.width + sx) * 4
      const target = (y * width + x) * 4
      data[target] = image.data[source]
      data[target + 1] = image.data[source + 1]
      data[target + 2] = image.data[source + 2]
      data[target + 3] = 255
    }
  }
  return { data, width, height, channels: 4 }
}

function maxCornerError(actual: { x: number; y: number }[], expected: { x: number; y: number }[]) {
  let max = 0
  for (let index = 0; index < 4; index++) {
    max = Math.max(
      max,
      Math.hypot(actual[index].x - expected[index].x, actual[index].y - expected[index].y)
    )
  }
  return max
}

test.group('Offline card detection', () => {
  test('detects a clear standard card quad', ({ assert }) => {
    const quad = rectangle(35, 32, 190, 128)
    const image = makeImage(240, 160, (x, y) => (insidePolygon(x, y, quad) ? 225 : 32))
    const result = detectCardQuad({ ...image, cardAspect: 85.6 / 53.98 })
    assert.isNotNull(result)
    const expected = quad.map((point) => ({ x: point.x / 240, y: point.y / 160 }))
    assert.isBelow(maxCornerError(result!.corners, expected), 0.035)
    assert.isAbove(result!.confidence, 0.55)
  })

  test('detects a perspective card and keeps corners ordered', ({ assert }) => {
    const quad = [
      { x: 52, y: 40 },
      { x: 186, y: 27 },
      { x: 203, y: 131 },
      { x: 35, y: 139 },
    ]
    const image = makeImage(240, 160, (x, y) => (insidePolygon(x, y, quad) ? 220 : 38))
    const result = detectCardQuad({ ...image, cardAspect: 85.6 / 53.98 })
    assert.isNotNull(result)
    const expected = quad.map((point) => ({ x: point.x / 240, y: point.y / 160 }))
    assert.isBelow(maxCornerError(result!.corners, expected), 0.06)
  })

  test('rejects cropped card, wrong aspect, dark frames and two competing cards', ({ assert }) => {
    const cropped = makeImage(240, 160, (x, y) =>
      insidePolygon(x, y, rectangle(-24, 30, 170, 130)) ? 225 : 35
    )
    assert.isNull(detectCardQuad(cropped))

    const wrongAspect = makeImage(240, 160, (x, y) =>
      insidePolygon(x, y, rectangle(40, 45, 200, 105)) ? 225 : 35
    )
    assert.isNull(detectCardQuad(wrongAspect))

    const dark = makeImage(240, 160, () => 18)
    assert.isNull(detectCardQuad(dark))

    const twoCards = makeImage(240, 160, (x, y) => {
      const left = insidePolygon(x, y, rectangle(15, 30, 115, 94))
      const right = insidePolygon(x, y, rectangle(130, 42, 230, 106))
      return left || right ? 225 : 35
    })
    assert.isNull(detectCardQuad(twoCards))
  })

  test('allows manual fallback for card-like non-standard shapes', ({ assert }) => {
    const diamond = makeImage(240, 160, (x, y) =>
      insidePolygon(x, y, [
        { x: 120, y: 20 },
        { x: 200, y: 80 },
        { x: 120, y: 140 },
        { x: 40, y: 80 },
      ])
        ? 225
        : 35
    )
    assert.isNull(detectCardQuad(diamond))
  })

  test('rejects cards that are too small or too blurred instead of guessing', ({ assert }) => {
    const tinyCard = makeImage(1000, 700, (x, y) =>
      x >= 40 && x < 100 && y >= 40 && y < 78 ? 230 : 35
    )
    assert.isNull(detectCardQuad({ ...tinyCard, cardAspect: 85.6 / 53.98 }))

    const sharp = makeImage(240, 160, (x, y) =>
      insidePolygon(x, y, rectangle(35, 32, 190, 128)) ? 225 : 32
    )
    const data = new Uint8ClampedArray(sharp.data)
    let width = sharp.width
    let height = sharp.height
    for (let pass = 0; pass < 14; pass++) {
      const next = new Uint8ClampedArray(data)
      for (let y = 2; y < height - 2; y++) {
        for (let x = 2; x < width - 2; x++) {
          let sum = 0
          let count = 0
          for (let oy = -2; oy <= 2; oy++) {
            for (let ox = -2; ox <= 2; ox++) {
              sum += data[((y + oy) * width + x + ox) * 4]
              count += 1
            }
          }
          const value = Math.round(sum / count)
          const offset = (y * width + x) * 4
          next[offset] = value
          next[offset + 1] = value
          next[offset + 2] = value
          next[offset + 3] = 255
        }
      }
      data.set(next)
    }
    assert.isNull(detectCardQuad({ data, width, height, channels: 4 }))
  })

  test('keeps synthetic measurement error under the 0.5 cm field tolerance', ({ assert }) => {
    const width = 1600
    const height = 1200
    const card = { x0: 100, y0: 100, x1: 400, y1: 289 }
    const objectWidth = 1200
    const picture = makeImage(width, height, (x, y) => {
      if (x >= card.x0 && x < card.x1 && y >= card.y0 && y < card.y1) {
        const inner = x >= card.x0 + 8 && x < card.x1 - 8 && y >= card.y0 + 8 && y < card.y1 - 8
        return inner ? 250 : 20
      }
      if (x >= 100 && x < 100 + objectWidth && y >= 1000 && y < 1100) return 225
      return 238
    })
    const analysis = downscaleNearest(picture, 1000)
    const found = detectCardQuad({
      ...analysis,
      cardAspect: 85.6 / 53.98,
    })
    assert.isNotNull(found)
    const corners: Point[] = found!.corners.map((point) => ({
      x: point.x * width,
      y: point.y * height,
    }))
    const homography = computeHomography(corners, referenceCorners(85.6, 53.98))
    assert.isNotNull(homography)
    const measuredMm = distanceMm(homography!, { x: 100, y: 1050 }, { x: 1300, y: 1050 })
    const expectedMm = objectWidth * (85.6 / 300)
    const errorCm = Math.abs(measuredMm - expectedMm) / 10
    assert.isAtMost(errorCm, 0.5, `selisih ${errorCm.toFixed(3)} cm`)
  })

  test('flags dark, flat, and good images for camera guidance', ({ assert }) => {
    const dark = makeImage(80, 80, () => 12)
    const darkResult = assessImageQuality(dark)
    assert.equal(darkResult.quality, 'rejected')
    assert.isTrue(darkResult.reasons.some((reason) => reason.includes('gelap')))

    const flat = makeImage(80, 80, () => 200)
    const flatResult = assessImageQuality(flat)
    assert.equal(flatResult.quality, 'rejected')
    assert.isTrue(flatResult.reasons.some((reason) => reason.includes('datar')))

    const clear = makeImage(240, 160, (x, y) =>
      insidePolygon(x, y, rectangle(35, 32, 190, 128)) ? 225 : 32
    )
    const clearResult = assessImageQuality(clear)
    assert.notEqual(clearResult.quality, 'rejected')
    assert.isAbove(clearResult.sharpness, 10)
  })
})
