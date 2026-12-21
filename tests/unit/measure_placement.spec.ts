import { test } from '@japa/runner'
import { assessCardQuadPlacement, type PlacementPixels } from '../../shared/measure/placement.js'

const CARD_ASPECT = 85.6 / 53.98

function makeImage(width: number, height: number, painter: (x: number, y: number) => number) {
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
  return { data, width, height, channels: 4 as const } satisfies PlacementPixels
}

function cornersNormalized(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  height: number
) {
  return [
    { x: x0 / width, y: y0 / height },
    { x: x1 / width, y: y0 / height },
    { x: x1 / width, y: y1 / height },
    { x: x0 / width, y: y1 / height },
  ]
}

test.group('Card placement assessment', () => {
  test('passes a clean, straight, complete card that matches the photo edges', ({ assert }) => {
    const width = 400
    const height = 300
    const pixels = makeImage(width, height, (x, y) =>
      x >= 80 && x < 300 && y >= 60 && y < 198 ? 220 : 30
    )
    const result = assessCardQuadPlacement({
      corners: cornersNormalized(80, 60, 300, 198, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    assert.isFalse(result.blocking)
    assert.deepEqual(
      result.checks.map((check) => check.status),
      ['pass', 'pass', 'pass']
    )
  })

  test('passes a card with slightly uneven edges but still clearly visible', ({ assert }) => {
    const width = 400
    const height = 300
    const pixels = makeImage(width, height, (x, y) => {
      const top = 60 + 2.5 * Math.sin((x - 80) / 30)
      const bottom = 198 + 2.5 * Math.sin((x - 80) / 45)
      const left = 80 + 2.5 * Math.sin((y - 60) / 30)
      const right = 300 + 2.5 * Math.sin((y - 60) / 40)
      return x >= left && x < right && y >= top && y < bottom ? 220 : 30
    })
    const result = assessCardQuadPlacement({
      corners: cornersNormalized(80, 60, 300, 198, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    assert.isFalse(result.blocking)
    assert.deepEqual(
      result.checks.map((check) => check.status),
      ['pass', 'pass', 'pass']
    )
  })

  test('blocks a quad whose sides do not line up with the card edges in the photo', ({
    assert,
  }) => {
    const width = 400
    const height = 300
    const pixels = makeImage(width, height, (x, y) =>
      x >= 80 && x < 300 && y >= 60 && y < 198 ? 220 : 30
    )
    const result = assessCardQuadPlacement({
      corners: cornersNormalized(112, 92, 268, 166, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    const edges = result.checks.find((check) => check.id === 'edges')
    assert.equal(edges?.status, 'fail')
    assert.isTrue(result.blocking)
  })

  test('fails a cropped card and a clearly distorted shape', ({ assert }) => {
    const width = 400
    const height = 300
    const pixels = makeImage(width, height, () => 200)
    const cropped = assessCardQuadPlacement({
      corners: cornersNormalized(1, 60, 300, 198, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    assert.isTrue(cropped.blocking)
    assert.equal(cropped.checks.find((check) => check.id === 'complete')?.status, 'fail')

    const distorted = assessCardQuadPlacement({
      corners: cornersNormalized(40, 100, 360, 200, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    assert.isTrue(distorted.blocking)
    assert.equal(distorted.checks.find((check) => check.id === 'shape')?.status, 'fail')
  })

  test('warns instead of blocking for a slightly skewed but valid card', ({ assert }) => {
    const width = 400
    const height = 300
    const pixels = makeImage(width, height, (x, y) =>
      x >= 80 && x < 300 && y >= 60 && y < 175 ? 220 : 30
    )
    const result = assessCardQuadPlacement({
      corners: cornersNormalized(80, 60, 300, 175, width, height),
      cardAspect: CARD_ASPECT,
      imageSize: { width, height },
      pixels,
    })
    assert.isFalse(result.blocking)
    assert.equal(result.checks.find((check) => check.id === 'shape')?.status, 'warn')
  })
})
