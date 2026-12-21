import { test } from '@japa/runner'
import {
  assessItemCompleteness,
  dimensionKindsForPhotoSide,
  dimensionLabel,
  dimensionsComplete,
  inferShapeFromDimensions,
  kindsForShape,
  missingDimensions,
  missingPhotoGroups,
  orderedPhotoSides,
  photoGroupKey,
  photoRequirementSatisfied,
  photoSideRequirement,
  preciseDimensionValuesForSide,
  staleMeasurementKindCount,
  targetKey,
  targetLabel,
  type ItemDimensions,
} from '../../shared/measure/workflow.js'

test.group('Measure workflow', () => {
  test('lists dimensions according to shape', ({ assert }) => {
    assert.deepEqual(kindsForShape('box'), ['length', 'width', 'height'])
    assert.deepEqual(kindsForShape('cylinder'), ['diameter', 'height'])
    assert.deepEqual(kindsForShape('sphere'), ['diameter'])
    assert.deepEqual(kindsForShape('irregular'), ['length', 'width', 'height'])
  })

  test('formats dimension labels', ({ assert }) => {
    assert.equal(dimensionLabel('length'), 'Panjang')
    assert.equal(dimensionLabel('width'), 'Lebar')
    assert.equal(dimensionLabel('height'), 'Tinggi')
    assert.equal(dimensionLabel('diameter'), 'Diameter')
  })

  test('requires top plus one vertical side for a box', ({ assert }) => {
    assert.isTrue(photoRequirementSatisfied('box', ['top', 'front']))
    assert.isTrue(photoRequirementSatisfied('box', ['bottom', 'left']))
    assert.isFalse(photoRequirementSatisfied('box', ['top']))
    assert.isFalse(photoRequirementSatisfied('box', ['front', 'back']))
  })

  test('requires a side plus top or bottom for a cylinder', ({ assert }) => {
    assert.isTrue(photoRequirementSatisfied('cylinder', ['left', 'top']))
    assert.isTrue(photoRequirementSatisfied('cylinder', ['front', 'bottom']))
    assert.isFalse(photoRequirementSatisfied('cylinder', ['left']))
    assert.isFalse(photoRequirementSatisfied('cylinder', ['top', 'bottom']))
  })

  test('accepts any side photo for a sphere', ({ assert }) => {
    assert.isTrue(photoRequirementSatisfied('sphere', ['front']))
    assert.isTrue(photoRequirementSatisfied('sphere', ['top']))
    assert.isFalse(photoRequirementSatisfied('sphere', []))
  })

  test('requires top/bottom and a vertical side for irregular items', ({ assert }) => {
    assert.isTrue(photoRequirementSatisfied('irregular', ['top', 'front']))
    assert.isFalse(photoRequirementSatisfied('irregular', ['front', 'left']))
  })

  test('orders required patokan photo sides first and adjacent', ({ assert }) => {
    assert.deepEqual(orderedPhotoSides('box'), ['top', 'front', 'bottom', 'back', 'left', 'right'])
    assert.deepEqual(orderedPhotoSides('irregular'), [
      'top',
      'front',
      'bottom',
      'back',
      'left',
      'right',
    ])
    assert.deepEqual(orderedPhotoSides('cylinder'), [
      'front',
      'top',
      'back',
      'left',
      'right',
      'bottom',
    ])
    assert.deepEqual(orderedPhotoSides('sphere'), [
      'front',
      'back',
      'left',
      'right',
      'top',
      'bottom',
    ])
  })

  test('marks only patokan photo tiles as required, satisfied, or optional', ({ assert }) => {
    assert.equal(photoSideRequirement('box', [], 'top'), 'required')
    assert.equal(photoSideRequirement('box', [], 'front'), 'required')
    assert.equal(photoSideRequirement('box', [], 'bottom'), 'optional')
    assert.equal(photoSideRequirement('box', [], 'left'), 'optional')
    assert.equal(photoSideRequirement('box', ['top'], 'top'), 'satisfied')
    assert.equal(photoSideRequirement('box', ['top'], 'bottom'), 'optional')
    assert.equal(photoSideRequirement('box', ['top'], 'front'), 'required')
    assert.equal(photoSideRequirement('box', ['top', 'front'], 'left'), 'optional')
    assert.equal(photoSideRequirement('box', ['bottom'], 'bottom'), 'satisfied')
    assert.equal(photoSideRequirement('box', ['bottom'], 'top'), 'optional')
    assert.equal(photoSideRequirement('cylinder', [], 'top'), 'required')
    assert.equal(photoSideRequirement('cylinder', [], 'front'), 'required')
    assert.equal(photoSideRequirement('cylinder', ['left'], 'front'), 'optional')
    assert.equal(photoSideRequirement('cylinder', ['left'], 'top'), 'required')
    assert.equal(photoSideRequirement('cylinder', ['left'], 'left'), 'satisfied')
    assert.equal(photoSideRequirement('sphere', ['front'], 'top'), 'optional')
    assert.equal(photoSideRequirement('sphere', [], 'front'), 'required')
    assert.equal(photoSideRequirement('sphere', [], 'top'), 'optional')
  })

  test('builds stable target keys and readable labels', ({ assert }) => {
    assert.equal(targetKey('item'), 'item')
    assert.equal(targetKey('package'), 'package')
    assert.equal(targetKey('part', '  Tutup  Botol '), 'part:tutup botol')
    assert.equal(targetLabel('item'), 'Barang')
    assert.equal(targetLabel('package'), 'Kemasan')
    assert.equal(targetLabel('part', 'Tutup Botol'), 'Bagian: Tutup Botol')
  })

  test('checks dimensions according to shape', ({ assert }) => {
    const box: ItemDimensions = { lengthMm: 10, widthMm: 20, heightMm: 30 }
    assert.isTrue(dimensionsComplete('box', box))
    assert.deepEqual(missingDimensions('box', { lengthMm: 10 }), ['width', 'height'])
    assert.isTrue(dimensionsComplete('cylinder', { diameterMm: 10, heightMm: 20 }))
    assert.deepEqual(missingDimensions('cylinder', { diameterMm: 10 }), ['height'])
    assert.isTrue(dimensionsComplete('sphere', { diameterMm: 10 }))
    assert.deepEqual(missingDimensions('sphere', { diameterMm: 0 }), ['diameter'])
    assert.isFalse(dimensionsComplete('box', { lengthMm: 10, widthMm: Number.NaN, heightMm: 1 }))
  })

  test('reports missing measurement photo groups without optional documentation', ({ assert }) => {
    assert.deepEqual(missingPhotoGroups('box', ['top', 'front']), [])
    assert.deepEqual(missingPhotoGroups('box', ['top']), [['front', 'back', 'left', 'right']])
    assert.deepEqual(missingPhotoGroups('box', ['left', 'bottom']), [])
    assert.deepEqual(missingPhotoGroups('cylinder', ['top']), [['front', 'back', 'left', 'right']])
    assert.equal(photoGroupKey(['front', 'back']), 'back+front')
  })

  test('maps photo sides to dimensions that precise mode can really fill', ({ assert }) => {
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'top'), ['length', 'width'])
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'front'), ['length', 'height'])
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'back'), ['length', 'height'])
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'left'), ['width', 'height'])
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'right'), ['width', 'height'])
    assert.deepEqual(dimensionKindsForPhotoSide('cylinder', 'top'), ['diameter'])
    assert.deepEqual(dimensionKindsForPhotoSide('cylinder', 'front'), ['diameter', 'height'])
    assert.deepEqual(dimensionKindsForPhotoSide('sphere', 'top'), ['diameter'])
    assert.deepEqual(dimensionKindsForPhotoSide('box', 'unknown'), [])

    const top = preciseDimensionValuesForSide('box', 'top', 200, 100)
    assert.deepEqual(top, { length: 200, width: 100 })
    const front = preciseDimensionValuesForSide('box', 'front', 200, 120)
    assert.deepEqual(front, { length: 200, height: 120 })
    const left = preciseDimensionValuesForSide('box', 'left', 80, 120)
    assert.deepEqual(left, { width: 80, height: 120 })
    assert.deepEqual(preciseDimensionValuesForSide('box', 'right', 80, 120), {
      width: 80,
      height: 120,
    })
  })

  test('counts only stale measurements that are still the latest relevant evidence', ({
    assert,
  }) => {
    const rows = [
      { kind: 'length', stale: true, updatedAt: 10, points: { targetKind: 'item' } },
      { kind: 'diameter', stale: true, updatedAt: 10, points: { targetKind: 'item' } },
      { kind: 'height', stale: true, updatedAt: 10, points: { targetKind: 'item' } },
      { kind: 'diameter', stale: false, updatedAt: 20, points: { targetKind: 'item' } },
      { kind: 'height', stale: false, updatedAt: 20, points: { targetKind: 'item' } },
      { kind: 'height', stale: true, updatedAt: 30, points: { targetKind: 'package' } },
    ]
    assert.equal(staleMeasurementKindCount(rows, 'cylinder', 'item'), 0)

    assert.equal(
      staleMeasurementKindCount(
        [{ kind: 'diameter', stale: true, updatedAt: 10, points: { targetKind: 'item' } }],
        'cylinder',
        'item'
      ),
      1
    )
    assert.equal(
      staleMeasurementKindCount(
        [{ kind: 'length', stale: true, updatedAt: 10, points: { targetKind: 'item' } }],
        'cylinder',
        'item'
      ),
      0
    )
    assert.equal(
      staleMeasurementKindCount(
        [
          { kind: 'height', stale: true, updatedAt: 30, points: { targetKind: 'item' } },
          { kind: 'height', stale: false, updatedAt: 20, points: { targetKind: 'item' } },
        ],
        'cylinder',
        'item'
      ),
      1
    )
  })

  test('infers legacy shape from diameter and box dimensions', ({ assert }) => {
    assert.equal(inferShapeFromDimensions({ diameterMm: 17.1, heightMm: 99.2 }), 'cylinder')
    assert.equal(inferShapeFromDimensions({ diameterMm: 17.1 }), 'sphere')
    assert.equal(inferShapeFromDimensions({ lengthMm: 10, widthMm: 20, heightMm: 30 }), 'box')
  })

  test('manual measurement requires dimensions but skips measurement photos and stale checks', ({
    assert,
  }) => {
    const manualComplete = assessItemCompleteness({
      shape: 'cylinder',
      dimensions: { diameterMm: 171, heightMm: 992 },
      sides: [],
      measureMethod: 'manual',
      staleMeasurementCount: 3,
      exceptedPhotoGroups: [['front', 'back', 'left', 'right']],
    })
    assert.equal(manualComplete.status, 'complete')
    assert.equal(manualComplete.photoStatus, 'manual')
    assert.equal(manualComplete.measureMethod, 'manual')
    assert.deepEqual(manualComplete.missingPhotoGroups, [])
    assert.deepEqual(manualComplete.blockedPhotoGroups, [])
    assert.equal(manualComplete.staleMeasurementCount, 0)
    assert.isTrue(manualComplete.ready)

    const manualMissingHeight = assessItemCompleteness({
      shape: 'cylinder',
      dimensions: { diameterMm: 171 },
      sides: ['documentation'],
      measureMethod: 'manual',
    })
    assert.equal(manualMissingHeight.status, 'needs_dimensions')
    assert.deepEqual(manualMissingHeight.missingDimensions, ['height'])
    assert.isFalse(manualMissingHeight.ready)
  })

  test('documentation photos do not satisfy measurement photo groups', ({ assert }) => {
    assert.deepEqual(missingPhotoGroups('box', ['top', 'documentation']), [
      ['front', 'back', 'left', 'right'],
    ])
    assert.isFalse(photoRequirementSatisfied('box', ['top', 'documentation']))
  })

  test('assesses item completeness including stale and excepted photos', ({ assert }) => {
    const complete = assessItemCompleteness({
      shape: 'box',
      dimensions: { lengthMm: 10, widthMm: 20, heightMm: 30 },
      sides: ['top', 'front'],
    })
    assert.equal(complete.status, 'complete')
    assert.isTrue(complete.ready)
    assert.equal(complete.photoStatus, 'complete')

    const missingPhoto = assessItemCompleteness({
      shape: 'box',
      dimensions: { lengthMm: 10, widthMm: 20, heightMm: 30 },
      sides: ['top'],
    })
    assert.equal(missingPhoto.status, 'needs_photo')
    assert.isFalse(missingPhoto.ready)
    assert.deepEqual(missingPhoto.missingDimensions, [])
    assert.deepEqual(missingPhoto.blockedPhotoGroups, [['front', 'back', 'left', 'right']])

    const missingDims = assessItemCompleteness({
      shape: 'sphere',
      dimensions: { lengthMm: 10, widthMm: 20, heightMm: 30 },
      sides: ['front'],
    })
    assert.equal(missingDims.status, 'needs_dimensions')
    assert.deepEqual(missingDims.missingDimensions, ['diameter'])
    assert.isFalse(missingDims.ready)

    const stale = assessItemCompleteness({
      shape: 'box',
      dimensions: { lengthMm: 10, widthMm: 20, heightMm: 30 },
      sides: ['top', 'front'],
      staleMeasurementCount: 1,
    })
    assert.equal(stale.status, 'needs_remeasure')
    assert.isFalse(stale.ready)

    const excepted = assessItemCompleteness({
      shape: 'box',
      dimensions: { lengthMm: 10, widthMm: 20, heightMm: 30 },
      sides: ['top'],
      exceptedPhotoGroups: [['front', 'back', 'left', 'right']],
    })
    assert.equal(excepted.status, 'needs_photo')
    assert.equal(excepted.photoStatus, 'excepted')
    assert.isTrue(excepted.ready)

    const exceptedButDimsMissing = assessItemCompleteness({
      shape: 'box',
      dimensions: { lengthMm: 10 },
      sides: ['top'],
      exceptedPhotoGroups: [['front', 'back', 'left', 'right']],
    })
    assert.isFalse(exceptedButDimsMissing.ready)
  })
})
