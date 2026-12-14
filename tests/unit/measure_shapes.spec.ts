import { test } from '@japa/runner'
import { assessView } from '../../shared/measure/quality.js'
import {
  cbmPreviewM3,
  resolveDimensions,
  type ViewMeasurement,
} from '../../shared/measure/shapes.js'

const front = (
  widthMm: number,
  heightMm: number,
  quality: 'good' | 'fair' = 'good'
): ViewMeasurement => ({
  view: 'front',
  widthMm,
  heightMm,
  quality,
})

const side = (
  widthMm: number,
  heightMm: number,
  quality: 'good' | 'fair' = 'good'
): ViewMeasurement => ({
  view: 'side',
  widthMm,
  heightMm,
  quality,
})

const rect = (x: number, y: number, w: number, h: number) => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
]

test.group('Measure shapes', () => {
  test('maps a box front and side into length, width, and averaged height', ({ assert }) => {
    const result = resolveDimensions('box', [front(200, 120), side(150, 118)])

    assert.equal(result.lengthMm, 200)
    assert.equal(result.widthMm, 150)
    assert.equal(result.heightMm, 119)
    assert.equal(result.quality, 'good')
    assert.deepEqual(result.warnings, [])
  })

  test('warns when heights differ by more than 8%', ({ assert }) => {
    const result = resolveDimensions('box', [front(200, 200), side(150, 150)])

    assert.equal(result.quality, 'fair')
    assert.equal(result.warnings.length, 1)
  })

  test('rejects a box without a side view', ({ assert }) => {
    const result = resolveDimensions('box', [front(200, 120)])

    assert.equal(result.quality, 'rejected')
    assert.isUndefined(result.lengthMm)
  })

  test('cylinder fills diameter and height only', ({ assert }) => {
    const result = resolveDimensions('cylinder', [front(80, 200)])

    assert.equal(result.diameterMm, 80)
    assert.equal(result.heightMm, 200)
    assert.isUndefined(result.lengthMm)
    assert.isUndefined(result.widthMm)
  })

  test('sphere averages width and height into diameter', ({ assert }) => {
    const result = resolveDimensions('sphere', [front(100, 104)])

    assert.equal(result.diameterMm, 102)
    assert.isUndefined(result.heightMm)
    assert.isUndefined(result.lengthMm)
  })

  test('irregular shapes are always an estimate', ({ assert }) => {
    const result = resolveDimensions('irregular', [front(200, 120), side(150, 118)])

    assert.equal(result.lengthMm, 200)
    assert.equal(result.quality, 'estimate')
  })

  test('rejects impossible dimensions', ({ assert }) => {
    const result = resolveDimensions('cylinder', [front(0, 200)])
    assert.equal(result.quality, 'rejected')

    const tooBig = resolveDimensions('cylinder', [front(6000, 200)])
    assert.equal(tooBig.quality, 'rejected')
  })

  test('CBM preview uses a bounding box per shape', ({ assert }) => {
    const box = resolveDimensions('box', [front(200, 120), side(150, 118)])
    assert.closeTo(cbmPreviewM3(box)!, (200 * 150 * 119) / 1_000_000_000, 1e-12)

    const cylinder = resolveDimensions('cylinder', [front(80, 200)])
    assert.closeTo(cbmPreviewM3(cylinder)!, (80 * 80 * 200) / 1_000_000_000, 1e-12)

    const sphere = resolveDimensions('sphere', [front(100, 104)])
    assert.closeTo(cbmPreviewM3(sphere)!, 102 ** 3 / 1_000_000_000, 1e-12)
  })
})

test.group('Measure quality', () => {
  const imageSize = { w: 1000, h: 1000 }

  test('rejects a card smaller than 8% of the frame width', ({ assert }) => {
    const result = assessView({ referencePx: rect(0, 0, 70, 45), imageSize })

    assert.equal(result.quality, 'rejected')
    assert.include(result.reasons.join(' '), 'terlalu kecil')
  })

  test('rejects non-convex card corners', ({ assert }) => {
    const result = assessView({
      referencePx: [
        { x: 0, y: 0 },
        { x: 300, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 300 },
      ],
      imageSize,
    })

    assert.equal(result.quality, 'rejected')
  })

  test('downgrades on small tilt and rejects a large one', ({ assert }) => {
    const fair = assessView({ referencePx: rect(100, 100, 300, 190), imageSize, tiltDeg: 6 })
    assert.equal(fair.quality, 'fair')

    const rejected = assessView({ referencePx: rect(100, 100, 300, 190), imageSize, tiltDeg: 13 })
    assert.equal(rejected.quality, 'rejected')
  })

  test('accepts a well framed card', ({ assert }) => {
    const result = assessView({ referencePx: rect(100, 100, 300, 190), imageSize })

    assert.equal(result.quality, 'good')
    assert.deepEqual(result.reasons, [])
  })

  test('downgrades a photo whose x/y scale differs by more than 5%', ({ assert }) => {
    const result = assessView({
      referencePx: rect(100, 100, 300, 190),
      imageSize,
      scale: { x: 0.5, y: 0.53 },
    })

    assert.equal(result.quality, 'fair')
    assert.include(result.reasons.join(' ').toLowerCase(), 'miring')
  })

  test('rejects a photo whose x/y scale differs by more than 12%', ({ assert }) => {
    const result = assessView({
      referencePx: rect(100, 100, 300, 190),
      imageSize,
      scale: { x: 0.5, y: 0.58 },
    })

    assert.equal(result.quality, 'rejected')
  })

  test('keeps good quality when x/y scale is consistent', ({ assert }) => {
    const result = assessView({
      referencePx: rect(100, 100, 300, 190),
      imageSize,
      scale: { x: 0.5, y: 0.51 },
    })

    assert.equal(result.quality, 'good')
  })
})
