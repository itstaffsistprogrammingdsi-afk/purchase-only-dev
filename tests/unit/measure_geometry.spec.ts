import { test } from '@japa/runner'
import {
  applyHomography,
  boundingBoxMm,
  computeHomography,
  distanceMm,
  quadAreaPx,
  quadIsConvex,
  referenceCorners,
} from '../../app/lib/measure/geometry.js'

// Proyeksi sintetis: bidang mm -> piksel (perspektif ringan)
const truth = [1.8, 0.12, 320, 0.05, 1.75, 240, 0.0002, 0.0001, 1]
const project = (x: number, y: number) => {
  const w = truth[6] * x + truth[7] * y + truth[8]
  return {
    x: (truth[0] * x + truth[1] * y + truth[2]) / w,
    y: (truth[3] * x + truth[4] * y + truth[5]) / w,
  }
}

test.group('Measure geometry', () => {
  test('recovers a known rectangle from a reference card', ({ assert }) => {
    const card = referenceCorners(85.6, 53.98)
    const cardPx = card.map((corner) => project(corner.x, corner.y))
    const homography = computeHomography(cardPx, card)
    assert.isNotNull(homography)

    const boxMm = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 120 },
      { x: 0, y: 120 },
    ]
    const boxPx = boxMm.map((corner) => project(corner.x, corner.y))
    const size = boundingBoxMm(homography!, boxPx)

    assert.closeTo(size.widthMm, 200, 0.5)
    assert.closeTo(size.heightMm, 120, 0.5)
  })

  test('measures a distance on the reference plane', ({ assert }) => {
    const card = referenceCorners(85.6, 53.98)
    const cardPx = card.map((corner) => project(corner.x, corner.y))
    const homography = computeHomography(cardPx, card)!

    const start = project(10, 10)
    const end = project(60, 10)

    assert.closeTo(distanceMm(homography, start, end), 50, 0.05)
  })

  test('returns null for degenerate (collinear) reference points', ({ assert }) => {
    const points = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ]

    assert.isNull(computeHomography(points, referenceCorners(85.6, 53.98)))
  })

  test('returns null when reference corners collapse to one point', ({ assert }) => {
    const points = [
      { x: 20, y: 20 },
      { x: 20, y: 20 },
      { x: 20, y: 20 },
      { x: 20, y: 20 },
    ]

    assert.isNull(computeHomography(points, referenceCorners(85.6, 53.98)))
  })

  test('detects non-convex quads', ({ assert }) => {
    assert.isFalse(
      quadIsConvex([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 2, y: 2 },
        { x: 0, y: 10 },
      ])
    )
    assert.isTrue(
      quadIsConvex([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ])
    )
  })

  test('computes polygon area', ({ assert }) => {
    assert.closeTo(
      quadAreaPx([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 5 },
        { x: 0, y: 5 },
      ]),
      50,
      1e-9
    )
  })

  test('applyHomography round-trips a reference corner', ({ assert }) => {
    const card = referenceCorners(100, 50)
    const px = card.map((corner) => project(corner.x, corner.y))
    const homography = computeHomography(px, card)!

    const back = applyHomography(homography, px[2])
    assert.closeTo(back.x, 100, 0.01)
    assert.closeTo(back.y, 50, 0.01)
  })
})
