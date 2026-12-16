import { test } from '@japa/runner'
import {
  dimensionLabel,
  kindsForShape,
  orderedPhotoSides,
  photoRequirementSatisfied,
  photoSideRequirement,
  targetKey,
  targetLabel,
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
})
