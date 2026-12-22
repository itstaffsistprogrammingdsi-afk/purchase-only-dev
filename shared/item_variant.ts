/**
 * Bentuk varian yang disimpan sebagai snapshot pada item transaksi.
 * Snapshot nama tetap dipakai walau master varian berubah atau dihapus.
 */
export type VariantSnapshot = {
  variantId: string | null
  variantName: string | null
  variantCode: string | null
  variantGroup: string | null
}

export type VariantCopySource = {
  ownerId: string
  visitId: string
  name: string
  code: string | null
  productId: string | null
  productRef: string | null
  categoryId: string | null
  typeId: string | null
  typeName: string | null
  unit: string | null
  tradeName: string | null
  description: string | null
  qty: number
  pricePerUnit: number
  currency: string
  notes: string | null
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  targetWarehouseId: string | null
  targetDivisionId: string | null
}

export type VariantDuplicateSeed = VariantCopySource & VariantSnapshot

export function variantNameKey(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase()
}

export function itemDisplayName(
  name: string | null | undefined,
  variantName: string | null | undefined
) {
  const base = (name ?? '').trim() || 'Barang baru'
  const variant = (variantName ?? '').trim()
  return variant ? `${base} - ${variant}` : base
}

/**
 * Menyalin data umum barang untuk varian baru. ID, foto, pengukuran, dan
 * metadata sinkronisasi sengaja tidak ikut karena item hasil duplikasi wajib
 * menjadi draft independen dengan bukti foto sendiri.
 */
export function duplicateVariantSeed(
  source: VariantCopySource,
  target: VariantSnapshot
): VariantDuplicateSeed {
  return {
    ownerId: source.ownerId,
    visitId: source.visitId,
    name: source.name,
    code: source.code,
    productId: source.productId,
    productRef: source.productRef,
    categoryId: source.categoryId,
    typeId: source.typeId,
    typeName: source.typeName,
    unit: source.unit,
    tradeName: source.tradeName,
    description: source.description,
    qty: source.qty,
    pricePerUnit: source.pricePerUnit,
    currency: source.currency,
    notes: source.notes,
    lengthMm: source.lengthMm,
    widthMm: source.widthMm,
    heightMm: source.heightMm,
    diameterMm: source.diameterMm,
    targetWarehouseId: source.targetWarehouseId,
    targetDivisionId: source.targetDivisionId,
    variantId: target.variantId,
    variantName: target.variantName,
    variantCode: target.variantCode,
    variantGroup: target.variantGroup,
  }
}
