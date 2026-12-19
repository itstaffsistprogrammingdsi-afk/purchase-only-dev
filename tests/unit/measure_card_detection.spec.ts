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

type RgbPainter = (x: number, y: number) => [number, number, number]

function makeRgbImage(width: number, height: number, painter: RgbPainter): ImagePixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [red, green, blue] = painter(x, y)
      const offset = (y * width + x) * 4
      data[offset] = Math.max(0, Math.min(255, Math.round(red)))
      data[offset + 1] = Math.max(0, Math.min(255, Math.round(green)))
      data[offset + 2] = Math.max(0, Math.min(255, Math.round(blue)))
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

  test('keeps synthetic measurement error within the 1–4 mm field tolerance', ({ assert }) => {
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
    assert.isAtMost(errorCm, 0.4, `selisih ${(errorCm * 10).toFixed(2)} mm`)
  })

  test('detects a bright card in a cluttered desk scene instead of background rectangles', ({
    assert,
  }) => {
    const width = 600
    const height = 800
    const cardQuad = [
      { x: 165, y: 100 },
      { x: 435, y: 92 },
      { x: 438, y: 262 },
      { x: 162, y: 268 },
    ]
    const image = makeRgbImage(width, height, (x, y) => {
      // Meja biru dengan pola garis terang yang ramai.
      if (insidePolygon(x, y, cardQuad)) {
        const band = y > 244 && y < 252
        return band ? [178, 44, 34] : [228, 230, 222]
      }
      if (x >= 380 && x < 590 && y >= 430 && y < 760) {
        const frame = x < 386 || x > 583 || y < 436 || y > 753
        const bar = Math.abs(x - 505) < 12 && y > 470 && y < 720
        if (frame || bar) return [80, 120, 170]
        return [14, 22, 38]
      }
      if (x >= 90 && x < 350 && y >= 540 && y < 790) {
        const edge = x < 96 || x > 343 || y < 546 || y > 783
        const stripe = Math.abs(y - 665) < 6
        return edge || stripe ? [100, 70, 38] : [140, 104, 64]
      }
      const whiteStripe = Math.abs(x - 70) < 5 || Math.abs(y - 360) < 5
      return whiteStripe ? [165, 172, 166] : [24, 46, 82]
    })

    const result = detectCardQuad({ ...image, cardAspect: 85.6 / 53.98 })
    const expected = cardQuad.map((point) => ({ x: point.x / width, y: point.y / height }))
    assert.isNotNull(result)
    const error = maxCornerError(result!.corners, expected)
    assert.isBelow(error, 0.03, `selisih ${error.toFixed(4)} ${JSON.stringify(result!.corners)}`)
  })

  test('detects a card on a busy desk with many competing straight edges, without picking a clutter quad', ({
    assert,
  }) => {
    const width = 600
    const height = 800
    const cardQuad = [
      { x: 220, y: 100 },
      { x: 340, y: 100 },
      { x: 340, y: 180 },
      { x: 220, y: 180 },
    ]
    const segmentDistance = (
      x: number,
      y: number,
      ax: number,
      ay: number,
      bx: number,
      by: number
    ) => {
      const dx = bx - ax
      const dy = by - ay
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
      return Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
    }
    let seed = 777
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    const sticks: {
      ax: number
      ay: number
      bx: number
      by: number
      minX: number
      maxX: number
      minY: number
      maxY: number
    }[] = []
    let attempts = 0
    while (sticks.length < 60 && attempts < 3000) {
      attempts += 1
      const angle = Math.PI * random()
      const cx = 20 + random() * (width - 40)
      const cy = 20 + random() * (height - 40)
      const half = (180 * (0.75 + random() * 0.5)) / 2
      const ax = cx - Math.cos(angle) * half
      const ay = cy - Math.sin(angle) * half
      const bx = cx + Math.cos(angle) * half
      const by = cy + Math.sin(angle) * half
      if (Math.min(ax, bx) < 4 || Math.max(ax, bx) > width - 4) continue
      if (Math.min(ay, by) < 4 || Math.max(ay, by) > height - 4) continue
      const minX = Math.min(ax, bx)
      const maxX = Math.max(ax, bx)
      const minY = Math.min(ay, by)
      const maxY = Math.max(ay, by)
      // Jangan menaruh garis latar tepat di dekat sisi kartu.
      if (maxX > 196 && minX < 364 && maxY > 76 && minY < 204) continue
      sticks.push({ ax, ay, bx, by, minX, maxX, minY, maxY })
    }

    const image = makeRgbImage(width, height, (x, y) => {
      if (insidePolygon(x, y, cardQuad)) {
        const t = (y - 100) / 80
        const text = y % 17 < 2 && x > 234 && x < 316 && t > 0.28 && y < 172
        const photo = x < 260 && t > 0.28 && t < 0.82
        if (text) return [148, 150, 146]
        if (photo) return [164, 176, 182]
        return t < 0.25 ? [198, 210, 214] : [230, 230, 226]
      }
      let onStick = false
      for (const stick of sticks) {
        if (x < stick.minX - 3 || x > stick.maxX + 3) continue
        if (y < stick.minY - 3 || y > stick.maxY + 3) continue
        if (segmentDistance(x, y, stick.ax, stick.ay, stick.bx, stick.by) <= 1) {
          onStick = true
          break
        }
      }
      const hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)
      const grain = ((hash ^ (hash >>> 13)) & 1023) / 1023 - 0.5
      const shade = Math.round((x / width - 0.5) * 10 + (y / height - 0.5) * 8 + grain * 22)
      if (onStick) return [185, 175, 130]
      return [46 + shade, 64 + shade, 60 + shade]
    })

    const result = detectCardQuad({ ...image, cardAspect: 85.6 / 53.98 })
    const expected = cardQuad.map((point) => ({ x: point.x / width, y: point.y / height }))
    assert.isNotNull(result)
    const error = maxCornerError(result!.corners, expected)
    assert.isBelow(error, 0.02, `selisih ${error.toFixed(4)} ${JSON.stringify(result!.corners)}`)
  })

  test('rejects dark, saturated, and cardboard rectangles instead of guessing', ({ assert }) => {
    const width = 600
    const height = 800
    const monitorQuad = [
      { x: 150, y: 90 },
      { x: 430, y: 84 },
      { x: 434, y: 262 },
      { x: 148, y: 268 },
    ]
    const boxQuad = [
      { x: 170, y: 400 },
      { x: 440, y: 392 },
      { x: 444, y: 560 },
      { x: 166, y: 568 },
    ]
    const image = makeRgbImage(width, height, (x, y) => {
      if (insidePolygon(x, y, monitorQuad)) {
        const grid = x % 44 < 3 || y % 40 < 3
        return grid ? [80, 130, 185] : [20, 34, 58]
      }
      if (insidePolygon(x, y, boxQuad)) {
        const pattern = (x - 170) % 36 < 4 || (y - 400) % 42 < 4
        return pattern ? [96, 68, 38] : [140, 106, 68]
      }
      const stripe = x % 88 < 7 || y % 190 < 6
      return stripe ? [190, 196, 188] : [36, 76, 128]
    })

    assert.isNull(detectCardQuad({ ...image, cardAspect: 85.6 / 53.98 }))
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
