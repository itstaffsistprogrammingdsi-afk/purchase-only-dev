import { test } from '@japa/runner'
import {
  measureLineMm,
  referenceSideForLine,
  referenceSideMm,
  segmentLengthPx,
} from '../../shared/measure/geometry.js'
import { assessLineView } from '../../shared/measure/quality.js'

const KTP = { widthMm: 85.6, heightMm: 53.98 }
const line = (x1: number, y1: number, x2: number, y2: number) => ({
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
})

test.group('Measure line geometry', () => {
  test('measures object line against the short side of a portrait card', ({ assert }) => {
    const result = measureLineMm({
      cardLine: line(10, 10, 110, 10),
      objectLine: line(200, 100, 600, 100),
      card: KTP,
    })

    assert.isNotNull(result)
    assert.equal(result!.referenceSide, 'short')
    assert.closeTo(result!.lengthMm, (400 * 53.98) / 100, 0.001)
  })

  test('measures object line against the long side of a portrait card', ({ assert }) => {
    const result = measureLineMm({
      cardLine: line(10, 10, 10, 110),
      objectLine: line(200, 100, 200, 400),
      card: KTP,
    })

    assert.isNotNull(result)
    assert.equal(result!.referenceSide, 'long')
    assert.closeTo(result!.lengthMm, (300 * 85.6) / 100, 0.001)
  })

  test('uses the Euclidean length for diagonal object lines', ({ assert }) => {
    const result = measureLineMm({
      cardLine: line(0, 0, 100, 0),
      objectLine: line(0, 0, 60, 80),
      card: KTP,
    })

    assert.isNotNull(result)
    assert.closeTo(result!.lengthMm, 53.98, 0.001)
  })

  test('allows an explicit reference side override', ({ assert }) => {
    const result = measureLineMm({
      cardLine: line(0, 0, 100, 0),
      objectLine: line(0, 0, 200, 0),
      card: KTP,
      referenceSide: 'long',
    })

    assert.isNotNull(result)
    assert.equal(result!.referenceSide, 'long')
    assert.closeTo(result!.lengthMm, 171.2, 0.001)
  })

  test('uses the explicit short side even when the card line is vertical', ({ assert }) => {
    const result = measureLineMm({
      cardLine: line(10, 0, 10, 660),
      objectLine: line(500, 100, 500, 664),
      card: KTP,
      referenceSide: 'short',
    })

    assert.isNotNull(result)
    assert.equal(result!.referenceSide, 'short')
    assert.closeTo(result!.lengthMm, (564 * 53.98) / 660, 0.001)
  })

  test('rejects empty lines and invalid card sizes', ({ assert }) => {
    assert.isNull(
      measureLineMm({
        cardLine: line(10, 10, 10, 10),
        objectLine: line(0, 0, 100, 0),
        card: KTP,
      })
    )
    assert.isNull(
      measureLineMm({
        cardLine: line(0, 0, 100, 0),
        objectLine: line(20, 20, 20, 20),
        card: KTP,
      })
    )
    assert.isNull(
      measureLineMm({
        cardLine: line(0, 0, 100, 0),
        objectLine: line(0, 0, 100, 0),
        card: { widthMm: 0, heightMm: 53.98 },
      })
    )
  })

  test('derives card reference side from line orientation and card size', ({ assert }) => {
    assert.equal(referenceSideForLine(line(0, 0, 100, 10)), 'short')
    assert.equal(referenceSideForLine(line(0, 0, 10, 100)), 'long')
    assert.equal(referenceSideMm(KTP, 'long'), 85.6)
    assert.equal(referenceSideMm(KTP, 'short'), 53.98)
    assert.closeTo(segmentLengthPx(line(0, 0, 3, 4)), 5, 1e-9)
  })
})

test.group('Measure line quality', () => {
  const imageSize = { w: 1000, h: 700 }

  test('returns estimate for normal card and object lines', ({ assert }) => {
    const result = assessLineView({
      cardLine: line(50, 100, 150, 100),
      objectLine: line(300, 200, 600, 200),
      imageSize,
    })

    assert.equal(result.quality, 'estimate')
    assert.deepEqual(result.reasons, [])
  })

  test('rejects a card line that is too short in frame', ({ assert }) => {
    const result = assessLineView({
      cardLine: line(50, 100, 90, 100),
      objectLine: line(300, 200, 600, 200),
      imageSize,
    })

    assert.equal(result.quality, 'rejected')
    assert.include(result.reasons.join(' ').toLowerCase(), 'kartu')
  })

  test('rejects an empty object line', ({ assert }) => {
    const result = assessLineView({
      cardLine: line(50, 100, 150, 100),
      objectLine: line(300, 200, 300, 200),
      imageSize,
    })

    assert.equal(result.quality, 'rejected')
    assert.include(result.reasons.join(' ').toLowerCase(), 'barang')
  })

  test('downgrades a diagonal card reference line with a warning', ({ assert }) => {
    const result = assessLineView({
      cardLine: line(50, 100, 130, 170),
      objectLine: line(300, 200, 600, 200),
      imageSize,
    })

    assert.equal(result.quality, 'fair')
    assert.isAbove(result.reasons.length, 0)
  })
})
