import { test } from '@japa/runner'
import {
  applyHomography,
  boundingBoxMm,
  computeHomography,
  distanceMm,
  quadAreaPx,
  quadIsConvex,
  referenceCorners,
  referenceCornersForQuad,
  referenceSideForQuad,
  scaleFromReferenceBox,
  sizeFromBoxMm,
} from '../../shared/measure/geometry.js'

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

  test('derives per-axis scale from a landscape reference box', ({ assert }) => {
    const scale = scaleFromReferenceBox(
      { x: 0, y: 0, width: 171.2, height: 107.96 },
      { widthMm: 85.6, heightMm: 53.98 }
    )

    assert.isNotNull(scale)
    assert.closeTo(scale!.x, 0.5, 0.001)
    assert.closeTo(scale!.y, 0.5, 0.001)
  })

  test('swaps card sides for a portrait reference box', ({ assert }) => {
    const scale = scaleFromReferenceBox(
      { x: 0, y: 0, width: 107.96, height: 171.2 },
      { widthMm: 85.6, heightMm: 53.98 }
    )

    assert.isNotNull(scale)
    assert.closeTo(scale!.x, 53.98 / 107.96, 0.001)
    assert.closeTo(scale!.y, 85.6 / 171.2, 0.001)
  })

  test('maps a portrait card quad so the long physical side follows the tall axis', ({
    assert,
  }) => {
    const portraitCorners = referenceCorners(53.98, 85.6)
    const portraitPx = portraitCorners.map((corner) => project(corner.x, corner.y))
    const reference = referenceCornersForQuad(portraitPx, { widthMm: 85.6, heightMm: 53.98 })
    assert.deepEqual(reference, referenceCorners(53.98, 85.6))

    const homography = computeHomography(portraitPx, reference)
    assert.isNotNull(homography)
    const measured = distanceMm(homography!, project(20, 0), project(20, 60))
    assert.closeTo(measured, 60, 0.05)
  })

  test('maps a landscape card quad so the long physical side follows the wide axis', ({
    assert,
  }) => {
    const landscapeCorners = referenceCorners(85.6, 53.98)
    const landscapePx = landscapeCorners.map((corner) => project(corner.x, corner.y))
    const reference = referenceCornersForQuad(landscapePx, { widthMm: 85.6, heightMm: 53.98 })
    assert.deepEqual(reference, referenceCorners(85.6, 53.98))
  })

  test('uses detected quad orientation for a real portrait photo (no swapped side)', ({
    assert,
  }) => {
    // Sudut kartu dan garis tinggi botol dari foto lapangan 1080×1440.
    const cardPx = [
      { x: 305.9588811889209, y: 608.2542465608303 },
      { x: 536.9906645510501, y: 606.2252122434357 },
      { x: 538.7457710886061, y: 959.2358362260916 },
      { x: 326.6427060347366, y: 953.1253437663062 },
    ]
    const referenceSide = referenceSideForQuad(cardPx)
    assert.equal(referenceSide, 'short')
    const reference = referenceCornersForQuad(cardPx, { widthMm: 85.6, heightMm: 53.98 })
    assert.deepEqual(reference, referenceCorners(53.98, 85.6))
    const homography = computeHomography(cardPx, reference)
    assert.isNotNull(homography)
    const heightMm = distanceMm(
      homography!,
      { x: 651.8181766163218, y: 982.018163229611 },
      { x: 654.6541474082253, y: 453.4243611740405 }
    )
    assert.closeTo(heightMm, 122.9, 0.5)
  })

  test('rejects an empty reference box', ({ assert }) => {
    assert.isNull(
      scaleFromReferenceBox(
        { x: 0, y: 0, width: 0, height: 100 },
        { widthMm: 85.6, heightMm: 53.98 }
      )
    )
    assert.isNull(
      scaleFromReferenceBox(
        { x: 0, y: 0, width: 100, height: 100 },
        { widthMm: 0, heightMm: 53.98 }
      )
    )
  })

  test('converts an object box to mm with per-axis scale', ({ assert }) => {
    const size = sizeFromBoxMm({ x: 0.5, y: 0.5 }, { x: 0, y: 0, width: 400, height: 240 })

    assert.isNotNull(size)
    assert.closeTo(size!.widthMm, 200, 0.001)
    assert.closeTo(size!.heightMm, 120, 0.001)
  })

  test('rejects an empty object box or invalid scale', ({ assert }) => {
    assert.isNull(sizeFromBoxMm({ x: 0.5, y: 0.5 }, { x: 0, y: 0, width: 0, height: 100 }))
    assert.isNull(sizeFromBoxMm({ x: 0, y: 0.5 }, { x: 0, y: 0, width: 100, height: 100 }))
  })
})
