export type BootstrapUser = {
  id: string
  username: string
  fullName: string | null
  role: string
}

export type MasterSupplier = {
  id: string
  code: string | null
  name: string
  city: string | null
  currency: string | null
  updatedAt: string | null
}

export type MasterProduct = {
  id: string
  code: string | null
  name: string
  tradeName: string | null
  categoryId: string | null
  typeId: string | null
  unitId: string | null
  cbmPerUnit: number | null
  lengthCm: number | null
  widthCm: number | null
  heightCm: number | null
  diameterCm: number | null
  shape: string | null
  imageUrl?: string | null
  updatedAt: string | null
}

export type MasterBatch = {
  id: string
  batchNumber: string
  purchaseType: string
  country: string | null
  countries: string[]
  departureDate: string | null
  exchangeRate: number | null
  updatedAt: string | null
}

export type MasterWarehouse = {
  id: string
  code: string | null
  name: string
  type: string | null
  location: string | null
  updatedAt: string | null
}

export type MasterDivision = {
  id: string
  code: string | null
  name: string
  updatedAt: string | null
}

export type MasterCategory = {
  id: string
  code: string | null
  name: string
  updatedAt: string | null
}

export type MasterType = {
  id: string
  code: string | null
  name: string
  updatedAt: string | null
}

export type MasterUnit = {
  id: string
  name: string
  updatedAt: string | null
}

export type MasterVariant = {
  id: string
  productId: string
  name: string
  code: string | null
  updatedAt: string | null
}

export type CaptureVisit = {
  id: string
  name: string
  supplierId: string | null
  supplierName: string | null
  purchaseBatchId: string | null
  batchNumber: string | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  currency: string | null
  exchangeRate: number | null
  warehouseId: string | null
  warehouseName: string | null
  divisionId: string | null
  divisionName: string | null
  notes: string | null
  version: number | null
  updatedAt: string | null
}

export type CaptureItem = {
  id: string
  visitId: string
  name: string
  code: string | null
  productId: string | null
  variantId?: string | null
  variantName?: string | null
  variantCode?: string | null
  variantGroup?: string | null
  categoryId: string | null
  typeId: string | null
  typeName: string | null
  unit: string | null
  qty: number | null
  pricePerUnit: number | null
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  shape?: string | null
  measureMethod?: string | null
  currency: string | null
  notes: string | null
  version: number | null
  updatedAt: string | null
}

export type CapturePhoto = {
  id: string
  itemId: string
  side: string
  path: string
  sha256: string
  updatedAt: string | null
}

export type CaptureMeasurement = {
  id: string
  itemId: string
  photoId: string | null
  kind: string
  label: string | null
  measuredMm: number | null
  correctedMm: number | null
  quality: string
  method: string
  version: number | null
  updatedAt: string | null
}

export type CaptureReference = {
  id: string
  name: string
  widthMm: number | null
  heightMm: number | null
  verified: boolean
  updatedAt: string | null
}

export type BootstrapPayload = {
  user: BootstrapUser
  serverTime: string
  captureTablesReady: boolean
  limits: {
    suppliers: number
    products: number
    batches: number
  }
  truncated: {
    suppliers: boolean
    products: boolean
    batches: boolean
  }
  masters: {
    suppliers: MasterSupplier[]
    products: MasterProduct[]
    batches: MasterBatch[]
    warehouses: MasterWarehouse[]
    divisions: MasterDivision[]
    categories: MasterCategory[]
    types: MasterType[]
    units: MasterUnit[]
    variants: MasterVariant[]
  }
  capture: {
    visits: CaptureVisit[]
    items: CaptureItem[]
    photos: CapturePhoto[]
    measurements: CaptureMeasurement[]
    references: CaptureReference[]
  }
  counts: {
    suppliers: number
    products: number
    variants: number
    batches: number
    visits: number
    items: number
    photos: number
  }
}
