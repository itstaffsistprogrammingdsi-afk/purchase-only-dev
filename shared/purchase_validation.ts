export type ValidationIssue = {
  field: string
  message: string
}

export type VisitValidationInput = {
  name: string
  batchMode: 'existing' | 'new' | 'none'
  batchId: string
  batchNumber: string
  purchaseType: 'import' | 'local'
  countries: string
  supplierMode: 'existing' | 'new'
  supplierId: string
  supplierName: string
  targetCbm: string
  currency: string
  exchangeRate: string
  warehouseId: string
  divisionId: string
  departureDate: string
  invoiceDate: string
  dueDate: string
}

export type VisitValidationOptions = {
  hasWarehouseOptions?: boolean
  hasDivisionOptions?: boolean
}

export type ItemValidationInput = {
  productMode: 'existing' | 'new'
  productId: string
  name: string
  variantName: string
  variantCode: string
  qty: string
  pricePerUnit: string
  targetWarehouseId: string
  targetDivisionId: string
  lengthMm?: string
  widthMm?: string
  heightMm?: string
  diameterMm?: string
}

export type ItemValidationOptions = {
  hasWarehouseOptions?: boolean
  hasDivisionOptions?: boolean
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function parseDecimal(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed.replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

export function parseCountryCodes(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((code) => code.trim().toUpperCase())
        .filter((code) => /^[A-Z]{3}$/.test(code))
    ),
  ]
}

function checkOptionalDate(
  issues: ValidationIssue[],
  field: keyof VisitValidationInput,
  value: string,
  label: string
) {
  if (value.trim() && !DATE_PATTERN.test(value.trim())) {
    issues.push({ field, message: `${label} tidak valid (format YYYY-MM-DD).` })
  }
}

/**
 * Aturan validasi saat menyimpan form pembelian. Draft tetap boleh belum
 * lengkap; kelengkapan final dicek oleh checklist sebelum submit.
 */
export function validateVisitForm(
  input: VisitValidationInput,
  options: VisitValidationOptions = {}
): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (!input.name.trim()) {
    issues.push({ field: 'name', message: 'Judul pembelian wajib diisi.' })
  }
  if (input.batchMode === 'existing' && !input.batchId.trim()) {
    issues.push({ field: 'batchId', message: 'Pilih batch.' })
  }
  if (input.batchMode === 'new' && !input.batchNumber.trim()) {
    issues.push({ field: 'batchNumber', message: 'Isi nomor batch baru.' })
  }
  if (input.purchaseType === 'import' && parseCountryCodes(input.countries).length === 0) {
    issues.push({
      field: 'countries',
      message: 'Pembelian impor membutuhkan minimal satu negara yang dikunjungi.',
    })
  }
  if (input.supplierMode === 'existing' && !input.supplierId.trim()) {
    issues.push({ field: 'supplierId', message: 'Pilih supplier.' })
  }
  if (input.supplierMode === 'new' && !input.supplierName.trim()) {
    issues.push({ field: 'supplierName', message: 'Isi nama supplier baru.' })
  }
  if (options.hasWarehouseOptions && !input.warehouseId.trim()) {
    issues.push({ field: 'warehouseId', message: 'Pilih gudang tujuan default.' })
  }
  if (options.hasDivisionOptions && !input.divisionId.trim()) {
    issues.push({ field: 'divisionId', message: 'Pilih divisi tujuan default.' })
  }
  if (input.targetCbm.trim()) {
    const cbm = parseDecimal(input.targetCbm)
    if (cbm === null || cbm < 0) {
      issues.push({ field: 'targetCbm', message: 'Target CBM harus angka 0 atau lebih.' })
    }
  }
  if (input.purchaseType === 'import') {
    if (!input.currency.trim()) {
      issues.push({ field: 'currency', message: 'Mata uang wajib diisi.' })
    }
    if (!input.exchangeRate.trim()) {
      issues.push({ field: 'exchangeRate', message: 'Kurs wajib diisi.' })
    } else {
      const rate = parseDecimal(input.exchangeRate)
      if (rate === null || rate <= 0) {
        issues.push({ field: 'exchangeRate', message: 'Kurs harus angka lebih dari 0.' })
      }
    }
  }
  checkOptionalDate(issues, 'departureDate', input.departureDate, 'Tanggal keberangkatan')
  checkOptionalDate(issues, 'invoiceDate', input.invoiceDate, 'Tanggal invoice')
  checkOptionalDate(issues, 'dueDate', input.dueDate, 'Jatuh tempo')

  return issues
}

export function validateItemForm(
  input: ItemValidationInput,
  options: ItemValidationOptions = {}
): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if (input.productMode === 'existing' && !input.productId.trim()) {
    issues.push({
      field: 'productId',
      message: 'Pilih produk terdaftar atau ubah ke produk baru.',
    })
  }
  if (input.productMode === 'new' && !input.name.trim()) {
    issues.push({ field: 'name', message: 'Isi nama produk baru.' })
  }
  if (input.variantCode.trim() && !input.variantName.trim()) {
    issues.push({ field: 'variantName', message: 'Isi nama varian terlebih dahulu.' })
  }
  const qty = parseDecimal(input.qty)
  if (qty === null || !Number.isInteger(qty) || qty < 1) {
    issues.push({ field: 'qty', message: 'Qty harus bilangan bulat minimal 1.' })
  }
  const price = parseDecimal(input.pricePerUnit)
  if (price === null || price < 0) {
    issues.push({
      field: 'pricePerUnit',
      message: 'Harga satuan wajib diisi dan tidak boleh negatif.',
    })
  }
  if (options.hasWarehouseOptions && !input.targetWarehouseId.trim()) {
    issues.push({
      field: 'targetWarehouseId',
      message: 'Pilih gudang tujuan barang di bagian Lengkapi nanti.',
    })
  }
  if (options.hasDivisionOptions && !input.targetDivisionId.trim()) {
    issues.push({
      field: 'targetDivisionId',
      message: 'Pilih divisi tujuan barang di bagian Lengkapi nanti.',
    })
  }
  const dimensions: [keyof ItemValidationInput, string][] = [
    ['lengthMm', 'Panjang'],
    ['widthMm', 'Lebar'],
    ['heightMm', 'Tinggi'],
    ['diameterMm', 'Diameter'],
  ]
  for (const [field, label] of dimensions) {
    const raw = String(input[field] ?? '')
    if (!raw.trim()) continue
    const parsed = parseDecimal(raw)
    if (parsed === null || parsed <= 0) {
      issues.push({ field, message: `${label} harus angka lebih dari 0 (cm).` })
    }
  }

  return issues
}

export function firstValidationMessage(issues: ValidationIssue[]): string | null {
  return issues[0]?.message ?? null
}
