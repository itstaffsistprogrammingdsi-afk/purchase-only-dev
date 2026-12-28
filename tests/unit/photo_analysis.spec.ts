import { test } from '@japa/runner'
import {
  cbmFromDimensionsMm,
  dimensionsCmFromMm,
  measurePhotoLine,
  photoCardPresets,
} from '../../shared/measure/photo_analysis.js'

test.group('Photo measurement analysis', () => {
  const card = { id: 'ktp', name: 'KTP', widthMm: 85.6, heightMm: 53.98 }

  test('measures lines against a landscape card homography', ({ assert }) => {
    const corners: [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ] = [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.45 },
      { x: 0.1, y: 0.45 },
    ]
    const width = measurePhotoLine({
      corners,
      imageWidth: 1000,
      imageHeight: 750,
      card,
      line: { start: { x: 0.1, y: 0.2 }, end: { x: 0.5, y: 0.2 } },
    })
    assert.equal(width, 85.6)

    const doubled = measurePhotoLine({
      corners,
      imageWidth: 1000,
      imageHeight: 750,
      card,
      line: { start: { x: 0.1, y: 0.2 }, end: { x: 0.9, y: 0.2 } },
    })
    assert.equal(doubled, 171.2)
  })

  test('handles portrait orientation and A4 preset', ({ assert }) => {
    const corners: [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ] = [
      { x: 0.25, y: 0.1 },
      { x: 0.45, y: 0.1 },
      { x: 0.45, y: 0.7 },
      { x: 0.25, y: 0.7 },
    ]
    const height = measurePhotoLine({
      corners,
      imageWidth: 1000,
      imageHeight: 1000,
      card,
      line: { start: { x: 0.35, y: 0.1 }, end: { x: 0.35, y: 0.7 } },
    })
    assert.equal(height, 85.6)

    const presets = photoCardPresets()
    assert.lengthOf(presets, 2)
    assert.equal(presets[1].name, 'Kertas A4')
    presets.pop()
    assert.lengthOf(photoCardPresets(), 2)
  })

  test('rejects degenerate corners, short lines, and impossible sizes', ({ assert }) => {
    const corners: [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ] = [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.45 },
      { x: 0.1, y: 0.45 },
    ]
    assert.isNull(
      measurePhotoLine({
        corners,
        imageWidth: 1000,
        imageHeight: 750,
        card,
        line: { start: { x: 0.2, y: 0.2 }, end: { x: 0.2005, y: 0.2 } },
      })
    )
    assert.isNull(
      measurePhotoLine({
        corners: [
          { x: 0.1, y: 0.1 },
          { x: 0.2, y: 0.1 },
          { x: 0.3, y: 0.1 },
          { x: 0.4, y: 0.1 },
        ],
        imageWidth: 1000,
        imageHeight: 750,
        card,
        line: { start: { x: 0.1, y: 0.2 }, end: { x: 0.4, y: 0.2 } },
      })
    )
    const tinyCard = [
      { x: 0, y: 0 },
      { x: 0.001, y: 0 },
      { x: 0.001, y: 0.001 },
      { x: 0, y: 0.001 },
    ] as [
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
      { x: number; y: number },
    ]
    assert.isNull(
      measurePhotoLine({
        corners: tinyCard,
        imageWidth: 10000,
        imageHeight: 10000,
        card,
        line: { start: { x: 0.1, y: 0.1 }, end: { x: 0.9, y: 0.1 } },
      })
    )
    assert.isNull(
      measurePhotoLine({
        corners,
        imageWidth: 0,
        imageHeight: 750,
        card,
        line: { start: { x: 0.1, y: 0.2 }, end: { x: 0.5, y: 0.2 } },
      })
    )
  })

  test('converts shape-aware dimensions to cm and computes CBM', ({ assert }) => {
    assert.deepEqual(
      dimensionsCmFromMm({ shape: 'box', lengthMm: 203.3, widthMm: 49.5, heightMm: 39.6 }),
      { lengthCm: 20.33, widthCm: 4.95, heightCm: 3.96, diameterCm: 0 }
    )
    assert.deepEqual(dimensionsCmFromMm({ shape: 'cylinder', diameterMm: 70, heightMm: 180 }), {
      lengthCm: 0,
      widthCm: 0,
      heightCm: 18,
      diameterCm: 7,
    })
    assert.deepEqual(dimensionsCmFromMm({ shape: 'sphere', diameterMm: 100 }), {
      lengthCm: 0,
      widthCm: 0,
      heightCm: 0,
      diameterCm: 10,
    })

    assert.equal(
      cbmFromDimensionsMm({ shape: 'box', lengthMm: 200, widthMm: 100, heightMm: 50 }),
      0.001
    )
    assert.isAbove(cbmFromDimensionsMm({ shape: 'cylinder', diameterMm: 70, heightMm: 180 }), 0)
    assert.isAbove(cbmFromDimensionsMm({ shape: 'sphere', diameterMm: 100 }), 0)
    assert.equal(cbmFromDimensionsMm({ shape: 'box' }), 0)
  })
})
