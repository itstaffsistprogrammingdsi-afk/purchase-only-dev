import { test } from '@japa/runner'
import {
  duplicateVariantSeed,
  itemDisplayName,
  variantNameKey,
  type VariantCopySource,
} from '../../shared/item_variant.js'

const source: VariantCopySource = {
  ownerId: 'owner-1',
  visitId: 'visit-1',
  name: 'Tumbler',
  code: 'TMB',
  productId: 'product-1',
  productRef: null,
  categoryId: 'category-1',
  typeId: 'type-1',
  typeName: 'Minuman',
  unit: 'Pcs',
  tradeName: 'Tumbler Stainless',
  description: 'Tumbler 500 ml',
  qty: 12,
  pricePerUnit: 45000,
  currency: 'IDR',
  notes: 'Grafir logo',
  lengthMm: null,
  widthMm: null,
  heightMm: 180,
  diameterMm: 70,
  targetWarehouseId: 'warehouse-1',
  targetDivisionId: 'division-1',
}

test.group('Item variant', () => {
  test('formats product and variant names clearly', ({ assert }) => {
    assert.equal(itemDisplayName('Tumbler', 'Merah'), 'Tumbler — Merah')
    assert.equal(itemDisplayName('Tumbler', null), 'Tumbler')
    assert.equal(itemDisplayName('  ', 'Kuning'), 'Barang baru — Kuning')
  })

  test('normalizes variant names for duplicate checks', ({ assert }) => {
    assert.equal(variantNameKey('  Merah  '), 'merah')
    assert.equal(variantNameKey(null), '')
  })

  test('duplicates common data with the target variant but without identity or sync fields', ({
    assert,
  }) => {
    const seed = duplicateVariantSeed(source, {
      variantId: 'variant-kuning',
      variantName: 'Kuning',
      variantCode: 'TMB-K',
      variantGroup: 'Tumbler',
    })

    assert.equal(seed.productId, 'product-1')
    assert.equal(seed.categoryId, 'category-1')
    assert.equal(seed.typeName, 'Minuman')
    assert.equal(seed.unit, 'Pcs')
    assert.equal(seed.description, 'Tumbler 500 ml')
    assert.equal(seed.notes, 'Grafir logo')
    assert.equal(seed.qty, 12)
    assert.equal(seed.pricePerUnit, 45000)
    assert.equal(seed.currency, 'IDR')
    assert.equal(seed.diameterMm, 70)
    assert.equal(seed.heightMm, 180)
    assert.equal(seed.targetWarehouseId, 'warehouse-1')
    assert.equal(seed.targetDivisionId, 'division-1')
    assert.equal(seed.variantId, 'variant-kuning')
    assert.equal(seed.variantName, 'Kuning')
    assert.equal(seed.variantCode, 'TMB-K')
    assert.equal(seed.variantGroup, 'Tumbler')
    assert.notProperty(seed, 'id')
    assert.notProperty(seed, 'dirty')
    assert.notProperty(seed, 'syncState')
    assert.notProperty(seed, 'photos')
    assert.notProperty(seed, 'version')
  })
})
