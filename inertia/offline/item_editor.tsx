import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Ruler, Trash2 } from 'lucide-react'
import {
  duplicateVariantSeed,
  itemDisplayName,
  variantNameKey,
  type VariantSnapshot,
} from '@shared/item_variant'
import type { ShapeKind } from '@shared/measure/shapes'
import { cmToMm, formatCm } from '@shared/measure/units'
import {
  dimensionLabel,
  inferShapeFromDimensions,
  kindsForShape,
  staleMeasurementKindCount,
  type MeasureKind,
  type MeasureMethod,
} from '@shared/measure/workflow'
import { validateItemForm } from '@shared/purchase_validation'
import MeasureScreen, { type MeasureApplyPatch } from './measure_screen'
import { activeSetRows, getActiveTargetKey } from './measure_sets'
import PhotoGrid from './photo_grid'
import {
  deleteItemWithPhotos,
  listMeasurementsForItem,
  recordAudit,
  saveItem,
  saveMeasurement,
  touchVisit,
  type LocalItem,
  type LocalMeasurement,
  type LocalVisit,
  type MasterOptions,
} from './store'
import { Field, InlineNotice, ScreenHeader, Section } from './ui'
import { useConfirmDialog } from './confirm_dialog'

type ProductMode = 'existing' | 'new'
type DimensionKind = MeasureKind
type DimensionBadge = 'photo' | 'corrected'

const SHAPES: ShapeKind[] = ['box', 'cylinder', 'sphere', 'irregular']

function initialShapeForItem(item: LocalItem): ShapeKind {
  if (item.shape && SHAPES.includes(item.shape)) return item.shape
  return inferShapeFromDimensions({
    lengthMm: item.lengthMm,
    widthMm: item.widthMm,
    heightMm: item.heightMm,
    diameterMm: item.diameterMm,
  })
}

type VariantOption = {
  key: string
  variantId: string | null
  name: string
  code: string | null
  group: string | null
}

type FormState = {
  productMode: ProductMode
  productId: string
  productRef: string
  variantId: string
  variantName: string
  variantCode: string
  name: string
  code: string
  tradeName: string
  description: string
  categoryId: string
  typeId: string
  typeName: string
  unit: string
  qty: string
  pricePerUnit: string
  targetWarehouseId: string
  targetDivisionId: string
  lengthMm: string
  widthMm: string
  heightMm: string
  diameterMm: string
  shape: ShapeKind
  measureMethod: MeasureMethod
  notes: string
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function numberText(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

function numberOrNull(value: string) {
  const parsed = Number(value.replace(',', '.'))
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : null
}

function cmTextFromMm(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? formatCm(value) : ''
}

function cmToMmOrNull(value: string) {
  const cm = numberOrNull(value)
  return cm === null ? null : cmToMm(cm)
}

function variantOptionsFor(
  form: Pick<FormState, 'productMode' | 'productId' | 'productRef'>,
  items: LocalItem[],
  options: MasterOptions
): VariantOption[] {
  const byName = new Map<string, VariantOption>()

  function add(option: Omit<VariantOption, 'key'>) {
    const key = variantNameKey(option.name)
    if (!key) return
    const current = byName.get(key)
    if (current && (current.variantId || !option.variantId)) return
    byName.set(key, {
      ...option,
      key: option.variantId ? `id:${option.variantId}` : `name:${option.name}`,
    })
  }

  if (form.productMode === 'existing' && form.productId) {
    for (const row of options.variant ?? []) {
      if (text(row.data.productId) !== form.productId) continue
      add({ variantId: row.refId, name: row.name, code: row.code, group: null })
    }
  }

  for (const row of items) {
    const name = (row.variantName ?? '').trim()
    if (!name) continue
    const matches =
      form.productMode === 'existing'
        ? row.productId === form.productId
        : row.productRef === form.productRef
    if (!matches) continue
    add({
      variantId: row.variantId ?? null,
      name,
      code: row.variantCode ?? null,
      group: row.variantGroup ?? null,
    })
  }

  return [...byName.values()].sort((left, right) => left.name.localeCompare(right.name))
}

function latestMeasurements(rows: LocalMeasurement[]) {
  const latest = new Map<DimensionKind, LocalMeasurement>()
  for (const row of rows) {
    if (row.stale) continue
    if (!['length', 'width', 'height', 'diameter'].includes(row.kind)) continue
    const kind = row.kind as DimensionKind
    const current = latest.get(kind)
    if (!current || row.updatedAt >= current.updatedAt) latest.set(kind, row)
  }
  return latest
}

function summarizeMeasurements(rows: LocalMeasurement[]) {
  const badges: Partial<Record<DimensionKind, DimensionBadge>> = {}
  for (const [kind, row] of latestMeasurements(rows)) {
    if (row.correctedMm !== null) badges[kind] = 'corrected'
    else if (row.measuredMm !== null) badges[kind] = 'photo'
  }
  return badges
}

function initialForm(item: LocalItem, visit: LocalVisit, options: MasterOptions): FormState {
  const productMode: ProductMode = item.productId
    ? 'existing'
    : item.productRef
      ? 'new'
      : options.product.length > 0
        ? 'existing'
        : 'new'
  return {
    productMode,
    productId: item.productId ?? '',
    productRef: item.productRef ?? crypto.randomUUID(),
    variantId: item.variantId ?? '',
    variantName: item.variantName ?? '',
    variantCode: item.variantCode ?? '',
    name: item.name,
    code: item.code ?? '',
    tradeName: item.tradeName ?? '',
    description: item.description ?? '',
    categoryId: item.categoryId ?? '',
    typeId: item.typeId ?? '',
    typeName: item.typeName ?? '',
    unit: options.unit.find((row) => row.name === item.unit)?.refId ?? '',
    qty: String(item.qty || 1),
    pricePerUnit: item.pricePerUnit > 0 ? numberText(item.pricePerUnit) : '',
    targetWarehouseId: item.targetWarehouseId ?? visit.warehouseId ?? '',
    targetDivisionId: item.targetDivisionId ?? visit.divisionId ?? '',
    lengthMm: cmTextFromMm(item.lengthMm),
    widthMm: cmTextFromMm(item.widthMm),
    heightMm: cmTextFromMm(item.heightMm),
    diameterMm: cmTextFromMm(item.diameterMm),
    shape: initialShapeForItem(item),
    measureMethod: item.measureMethod === 'manual' ? 'manual' : 'photo',
    notes: item.notes ?? '',
  }
}

function itemValidationIssues(current: FormState, options: MasterOptions) {
  return validateItemForm(
    {
      productMode: current.productMode,
      productId: current.productId,
      name: current.name,
      variantName: current.variantName,
      variantCode: current.variantCode,
      qty: current.qty,
      pricePerUnit: current.pricePerUnit,
      targetWarehouseId: current.targetWarehouseId,
      targetDivisionId: current.targetDivisionId,
      lengthMm: current.lengthMm,
      widthMm: current.widthMm,
      heightMm: current.heightMm,
      diameterMm: current.diameterMm,
    },
    {
      hasWarehouseOptions: options.warehouse.length > 0,
      hasDivisionOptions: options.division.length > 0,
    }
  )
}

function sameForm(left: FormState, right: FormState) {
  return JSON.stringify(left) === JSON.stringify(right)
}

export default function ItemEditor({
  visit,
  item,
  items,
  options,
  focus,
  onSaved,
  onAddAnother,
  onDuplicated,
  onDeleted,
  onBack,
  setError,
  setNotice,
}: {
  visit: LocalVisit
  item: LocalItem
  items: LocalItem[]
  options: MasterOptions
  focus?: 'photos' | 'dimensions' | 'details'
  onSaved: (item: LocalItem) => void
  onAddAnother: () => Promise<boolean> | boolean | void
  onDuplicated: (item: LocalItem) => void
  onDeleted: () => void
  onBack: () => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(item, visit, options))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingAction, setSavingAction] = useState<'back' | 'add' | null>(null)
  const [laterOpen, setLaterOpen] = useState(false)
  const [photoReady, setPhotoReady] = useState<boolean | null>(null)
  const [shape, setShape] = useState<ShapeKind>(() => initialShapeForItem(item))
  const initialShape = useMemo(() => initialShapeForItem(item), [item])
  const [measureOpen, setMeasureOpen] = useState(false)
  const [staleMeasurements, setStaleMeasurements] = useState(0)
  const [measurementBadges, setMeasurementBadges] = useState<
    Partial<Record<DimensionKind, DimensionBadge>>
  >({})
  const [customVariant, setCustomVariant] = useState(false)
  const [duplicateOpen, setDuplicateOpen] = useState(false)
  const [duplicateChoice, setDuplicateChoice] = useState('')
  const [duplicateNewName, setDuplicateNewName] = useState('')
  const [duplicateNewCode, setDuplicateNewCode] = useState('')
  const [duplicateError, setDuplicateError] = useState<string | null>(null)
  const [duplicating, setDuplicating] = useState(false)
  const [productSearch, setProductSearch] = useState('')
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const savedFormRef = useRef(form)
  const formRef = useRef(form)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const actionInFlightRef = useRef(false)
  const autoMeasureRef = useRef(false)
  const itemRef = useRef(item)
  const photoSectionRef = useRef<HTMLElement>(null)
  const measureSectionRef = useRef<HTMLElement>(null)
  const laterSectionRef = useRef<HTMLDetailsElement>(null)
  const relevantKinds = useMemo(() => kindsForShape(shape), [shape])
  const variantOptions = useMemo(
    () => variantOptionsFor(form, items, options),
    [form, items, options]
  )
  const selectedVariantOption = useMemo(
    () =>
      variantOptions.find(
        (option) =>
          (form.variantId && option.variantId === form.variantId) ||
          (!form.variantId && variantNameKey(option.name) === variantNameKey(form.variantName))
      ),
    [form.variantId, form.variantName, variantOptions]
  )
  const variantSelectValue = customVariant
    ? '__new__'
    : form.variantName.trim()
      ? (selectedVariantOption?.key ?? `name:${form.variantName}`)
      : ''
  const duplicateOptions = useMemo(
    () =>
      variantOptions.filter((option) => {
        if (form.variantId && option.variantId === form.variantId) return false
        if (form.variantName && variantNameKey(option.name) === variantNameKey(form.variantName)) {
          return false
        }
        return true
      }),
    [form.variantId, form.variantName, variantOptions]
  )
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase('id')
    if (!query) return options.product
    return options.product.filter(
      (row) =>
        row.refId === form.productId ||
        [row.name, row.code, text(row.data.tradeName)]
          .filter(Boolean)
          .some((value) => String(value).toLocaleLowerCase('id').includes(query))
    )
  }, [form.productId, options.product, productSearch])

  useEffect(() => {
    itemRef.current = item
  }, [item])

  useEffect(() => {
    if (!focus) return
    if (focus === 'photos') {
      const frame = window.setTimeout(() => {
        photoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 120)
      return () => window.clearTimeout(frame)
    }
    if (focus === 'dimensions') {
      const frame = window.setTimeout(() => {
        measureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 120)
      return () => window.clearTimeout(frame)
    }
    const frame = window.setTimeout(() => {
      setLaterOpen(true)
      laterSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 120)
    return () => window.clearTimeout(frame)
  }, [focus])

  function buildItem(current: FormState): LocalItem {
    const base = itemRef.current
    const product = options.product.find((row) => row.refId === current.productId)
    const name =
      current.name.trim() ||
      product?.name ||
      (current.productMode === 'new' ? 'Produk baru' : 'Barang baru')
    const type = options.type.find((row) => row.refId === current.typeId)
    const unit = options.unit.find((row) => row.refId === current.unit)
    const variantName = current.variantName.trim() || null
    const variantGroup = variantName
      ? product?.name || (current.productMode === 'new' ? current.name.trim() : '') || null
      : null

    return {
      ...base,
      name,
      code: current.code.trim() || product?.code || null,
      productId: current.productMode === 'existing' ? current.productId || null : null,
      productRef: current.productMode === 'new' ? current.productRef : null,
      variantId: variantName ? current.variantId.trim() || null : null,
      variantName,
      variantCode: variantName ? current.variantCode.trim() || null : null,
      variantGroup,
      categoryId: current.categoryId || null,
      typeId: current.typeId || null,
      typeName: type?.name ?? null,
      unit: unit?.name ?? (current.unit || null),
      tradeName: current.tradeName.trim() || null,
      description: current.description.trim() || null,
      qty: Math.max(1, Math.floor(Number(current.qty) || 1)),
      pricePerUnit: Math.max(0, Number(current.pricePerUnit.replace(',', '.')) || 0),
      currency: visit.currency || 'IDR',
      notes: current.notes.trim() || null,
      lengthMm: cmToMmOrNull(current.lengthMm),
      widthMm: cmToMmOrNull(current.widthMm),
      heightMm: cmToMmOrNull(current.heightMm),
      diameterMm: cmToMmOrNull(current.diameterMm),
      shape: current.shape,
      measureMethod: current.measureMethod,
      targetWarehouseId: current.targetWarehouseId || null,
      targetDivisionId: current.targetDivisionId || null,
      version: base.version + 1,
      dirty: true,
      syncState: 'pending',
      // eslint-disable-next-line react-hooks/purity -- timestamp dibuat saat aksi simpan
      updatedAt: Date.now(),
    }
  }

  const refreshMeasurements = useCallback(
    async (shapeOverride?: ShapeKind) => {
      const [rows, activeKey] = await Promise.all([
        listMeasurementsForItem(item.id),
        getActiveTargetKey(item.id),
      ])
      setStaleMeasurements(staleMeasurementKindCount(rows, shapeOverride ?? shape, activeKey))
      setMeasurementBadges(summarizeMeasurements(activeSetRows(rows, activeKey)))
    },
    [item.id, shape]
  )

  /**
   * Selisih antara angka item dan hasil foto dianggap koreksi manual. Nilai
   * asli tetap tersimpan di measuredMm untuk audit; server menerima versi baru.
   */
  async function recordCorrections(next: LocalItem) {
    const [rows, activeKey] = await Promise.all([
      listMeasurementsForItem(item.id),
      getActiveTargetKey(item.id),
    ])
    const scoped = activeSetRows(rows, activeKey)
    let changed = false

    for (const [kind, row] of latestMeasurements(scoped)) {
      if (row.measuredMm === null) continue

      const value =
        kind === 'length'
          ? next.lengthMm
          : kind === 'width'
            ? next.widthMm
            : kind === 'height'
              ? next.heightMm
              : next.diameterMm
      if (value === null || !Number.isFinite(value)) continue

      const base = row.correctedMm ?? row.measuredMm
      if (value === base) continue

      const corrected = value === row.measuredMm ? null : value
      if (corrected === row.correctedMm) continue

      await saveMeasurement({
        ...row,
        correctedMm: corrected,
        version: row.version + 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        // eslint-disable-next-line react-hooks/purity -- timestamp dibuat saat aksi simpan
        updatedAt: Date.now(),
      })
      changed = true
    }

    if (changed) await refreshMeasurements()
  }

  async function persist(current: FormState) {
    const next = buildItem(current)
    await saveItem(next)
    await touchVisit(visit.id)
    await recordCorrections(next)
    itemRef.current = next
    savedFormRef.current = current
    return next
  }

  function cancelScheduledSave() {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  function schedule(current: FormState) {
    cancelScheduledSave()
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      persist(current).catch(() => setError('Perubahan barang gagal disimpan.'))
    }, 600)
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setFieldErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setForm((current) => {
      const next = { ...current, [key]: value }
      formRef.current = next
      schedule(next)
      return next
    })
  }

  const handlePhotosChanged = useCallback(
    (_count: number, ready?: boolean, nextShape?: ShapeKind) => {
      if (typeof ready === 'boolean') {
        setPhotoReady(ready)
        if (!ready) autoMeasureRef.current = false
      }
      if (nextShape) {
        setShape(nextShape)
        if (nextShape !== formRef.current.shape) {
          const next = { ...formRef.current, shape: nextShape }
          formRef.current = next
          setForm(next)
          schedule(next)
        }
      }
      void refreshMeasurements(nextShape)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- schedule stabil selama editor terbuka
    [refreshMeasurements]
  )

  const handlePhotoCaptured = useCallback(
    (readyForMeasure: boolean) => {
      if (formRef.current.measureMethod === 'manual') return
      if (!readyForMeasure || autoMeasureRef.current) return
      autoMeasureRef.current = true
      const current = formRef.current
      const hasAny = [current.lengthMm, current.widthMm, current.heightMm, current.diameterMm].some(
        (value) => value.trim() !== ''
      )
      if (hasAny) return
      setNotice('Foto lengkap. Silakan ukur barang dari foto.')
      setMeasureOpen(true)
    },
    [setNotice]
  )

  function dimensionBadge(kind: DimensionKind) {
    const badge = measurementBadges[kind]
    if (!badge) return null
    return (
      <span className={`measure-badge is-${badge}`}>
        {badge === 'corrected' ? 'Dikoreksi' : 'Dari foto (±)'}
      </span>
    )
  }

  useEffect(() => {
    let active = true
    Promise.all([listMeasurementsForItem(item.id), getActiveTargetKey(item.id)])
      .then(([rows, activeKey]) => {
        if (!active) return
        setStaleMeasurements(staleMeasurementKindCount(rows, shape, activeKey))
        setMeasurementBadges(summarizeMeasurements(activeSetRows(rows, activeKey)))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [item.id, shape])

  async function applyMeasuredDimensions(patch: MeasureApplyPatch) {
    const current = formRef.current
    const next: FormState = {
      ...current,
      lengthMm: patch.lengthMm !== undefined ? formatCm(patch.lengthMm) : current.lengthMm,
      widthMm: patch.widthMm !== undefined ? formatCm(patch.widthMm) : current.widthMm,
      heightMm: patch.heightMm !== undefined ? formatCm(patch.heightMm) : current.heightMm,
      diameterMm: patch.diameterMm !== undefined ? formatCm(patch.diameterMm) : current.diameterMm,
    }
    setForm(next)
    formRef.current = next
    cancelScheduledSave()
    await persist(next).catch(() => setError('Dimensi dari foto gagal disimpan.'))
  }

  function closeMeasure() {
    setMeasureOpen(false)
    refreshMeasurements().catch(() => undefined)
  }

  useEffect(() => {
    return () => {
      cancelScheduledSave()
      if (skipCleanupRef.current) return
      if (sameForm(formRef.current, savedFormRef.current)) return
      persist(formRef.current).catch(() => undefined)
    }
    // The cleanup must run only when the editor unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function chooseProduct(productId: string) {
    const product = options.product.find((row) => row.refId === productId)
    const current = formRef.current
    const productChanged = current.productId !== productId
    const next: FormState = {
      ...current,
      productId,
      ...(product
        ? {
            name: product.name,
            code: product.code ?? '',
            categoryId: text(product.data.categoryId) || current.categoryId,
            typeId: text(product.data.typeId) || current.typeId,
            unit: text(product.data.unitId) || current.unit,
            tradeName: text(product.data.tradeName) || current.tradeName,
          }
        : {}),
      variantId: productChanged ? '' : current.variantId,
      variantName: productChanged ? '' : current.variantName,
      variantCode: productChanged ? '' : current.variantCode,
    }
    formRef.current = next
    setForm(next)
    if (productChanged) {
      setCustomVariant(false)
      setDuplicateOpen(false)
      setDuplicateError(null)
    }
    schedule(next)
  }

  function switchMode(mode: ProductMode) {
    const current = formRef.current
    const modeChanged = current.productMode !== mode
    const next: FormState = {
      ...current,
      productMode: mode,
      productRef: mode === 'new' ? current.productRef || crypto.randomUUID() : current.productRef,
      variantId: modeChanged ? '' : current.variantId,
      variantName: modeChanged ? '' : current.variantName,
      variantCode: modeChanged ? '' : current.variantCode,
    }
    formRef.current = next
    setForm(next)
    if (modeChanged) {
      setCustomVariant(false)
      setDuplicateOpen(false)
      setDuplicateError(null)
    }
    schedule(next)
  }

  function chooseVariant(value: string) {
    const current = formRef.current
    if (value === '__new__') {
      const next: FormState = { ...current, variantId: '', variantName: '', variantCode: '' }
      formRef.current = next
      setForm(next)
      setCustomVariant(true)
      setDuplicateOpen(false)
      schedule(next)
      return
    }
    const option = variantOptions.find((row) => row.key === value)
    const next: FormState = {
      ...current,
      variantId: option?.variantId ?? '',
      variantName: option?.name ?? '',
      variantCode: option?.code ?? '',
    }
    formRef.current = next
    setForm(next)
    setCustomVariant(false)
    setDuplicateOpen(false)
    schedule(next)
  }

  function openDuplicate() {
    if (saving || duplicating || actionInFlightRef.current) return
    setDuplicateError(null)
    setDuplicateChoice('')
    setDuplicateNewName('')
    setDuplicateNewCode('')
    setDuplicateOpen(true)
  }

  async function duplicateVariant() {
    if (saving || duplicating || actionInFlightRef.current) return
    const current = formRef.current
    if (current.productMode === 'existing' && !current.productId) {
      setDuplicateError('Pilih produk terdaftar terlebih dahulu.')
      return
    }
    if (current.productMode === 'new' && !current.name.trim()) {
      setDuplicateError('Isi nama produk baru terlebih dahulu.')
      return
    }

    const productName =
      current.productMode === 'new'
        ? current.name.trim() || null
        : (options.product.find((row) => row.refId === current.productId)?.name ?? null)
    let target: VariantSnapshot
    if (duplicateChoice === '__new__') {
      const name = duplicateNewName.trim()
      if (!name) {
        setDuplicateError('Isi nama varian baru.')
        return
      }
      if (variantNameKey(name) === variantNameKey(current.variantName)) {
        setDuplicateError('Nama varian baru harus berbeda dari varian barang ini.')
        return
      }
      target = {
        variantId: null,
        variantName: name,
        variantCode: duplicateNewCode.trim() || null,
        variantGroup: productName,
      }
    } else {
      const option = duplicateOptions.find((row) => row.key === duplicateChoice)
      if (!option) {
        setDuplicateError('Pilih varian tujuan atau tambah varian baru.')
        return
      }
      if (
        (current.variantId && option.variantId === current.variantId) ||
        variantNameKey(option.name) === variantNameKey(current.variantName)
      ) {
        setDuplicateError('Pilih varian yang berbeda dari varian barang ini.')
        return
      }
      target = {
        variantId: option.variantId,
        variantName: option.name,
        variantCode: option.code,
        variantGroup: option.group ?? productName,
      }
    }

    actionInFlightRef.current = true
    setDuplicating(true)
    setDuplicateError(null)
    setError(null)
    cancelScheduledSave()
    skipCleanupRef.current = true
    try {
      const source = await persist(current)
      const seed = duplicateVariantSeed(source, {
        variantId: target.variantId,
        variantName: target.variantName,
        variantCode: target.variantCode,
        variantGroup: target.variantGroup ?? source.variantGroup ?? source.name,
      })
      const duplicate: LocalItem = {
        id: crypto.randomUUID(),
        ...seed,
        version: 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        conflictServer: null,
        updatedAt: Date.now(),
      }
      await saveItem(duplicate)
      await touchVisit(visit.id)
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: visit.id,
        entityId: duplicate.id,
        type: 'item_created',
        summary: `${itemDisplayName(duplicate.name, duplicate.variantName)} dibuat sebagai duplikat varian.`,
      })
      setNotice(
        `Duplikat ${itemDisplayName(duplicate.name, duplicate.variantName)} dibuat. Foto dikosongkan; ambil foto untuk varian ini.`
      )
      onDuplicated(duplicate)
    } catch (caught) {
      actionInFlightRef.current = false
      skipCleanupRef.current = false
      setDuplicating(false)
      setError(caught instanceof Error ? caught.message : 'Varian gagal diduplikasi.')
    }
  }

  async function flushAndBack() {
    if (actionInFlightRef.current) return
    cancelScheduledSave()
    skipCleanupRef.current = true
    if (!sameForm(formRef.current, savedFormRef.current)) {
      await persist(formRef.current).catch(() => undefined)
    }
    onBack()
  }

  async function saveAction(action: 'back' | 'add') {
    if (actionInFlightRef.current) return
    const current = formRef.current
    const issues = itemValidationIssues(current, options)
    if (issues.length > 0) {
      const next: Record<string, string> = {}
      for (const issue of issues) {
        if (!next[issue.field]) next[issue.field] = issue.message
      }
      setFieldErrors(next)
      setFormError(issues[0].message)
      if (issues[0].message.includes('Lengkapi nanti')) setLaterOpen(true)
      return
    }
    setFieldErrors({})

    actionInFlightRef.current = true
    setSaving(true)
    setSavingAction(action)
    setFormError(null)
    setError(null)
    skipCleanupRef.current = true
    cancelScheduledSave()
    const createdBefore =
      itemRef.current.version === 1 &&
      !itemRef.current.name &&
      !itemRef.current.pricePerUnit &&
      itemRef.current.syncState !== 'synced'
    try {
      const next = await persist(current)
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: visit.id,
        entityId: next.id,
        type: createdBefore ? 'item_created' : 'item_updated',
        summary: `${itemDisplayName(next.name, next.variantName)} disimpan.`,
      })
      if (action === 'back') {
        setNotice('Barang tersimpan di perangkat.')
        onSaved(next)
        return
      }
      const photosComplete = formRef.current.measureMethod === 'manual' || photoReady !== false
      setNotice(
        photosComplete
          ? 'Barang tersimpan. Siap menambah barang berikutnya.'
          : 'Barang tersimpan, tetapi foto ukur wajib belum lengkap. Lengkapi sebelum meninggalkan pemasok.'
      )
      const added = await onAddAnother()
      if (added === false) {
        actionInFlightRef.current = false
        skipCleanupRef.current = false
      }
    } catch (caught) {
      actionInFlightRef.current = false
      skipCleanupRef.current = false
      setError(caught instanceof Error ? caught.message : 'Barang gagal disimpan.')
    } finally {
      setSaving(false)
      setSavingAction(null)
    }
  }

  function remove() {
    confirm({
      title: 'Hapus barang ini?',
      description:
        'Barang beserta fotonya akan dihapus dari draft. Salinan foto di Galeri tetap disimpan sebagai arsip.',
      confirmLabel: 'Hapus barang',
      danger: true,
      onConfirm: async () => {
        skipCleanupRef.current = true
        cancelScheduledSave()
        try {
          await deleteItemWithPhotos(item.id)
          await touchVisit(visit.id)
          await recordAudit({
            ownerId: visit.ownerId,
            visitId: visit.id,
            entityId: item.id,
            type: 'item_deleted',
            summary: `${itemDisplayName(item.name, item.variantName)} dihapus.`,
          })
          onDeleted()
        } catch {
          setError('Barang gagal dihapus.')
        }
      },
    })
  }

  const photoCountLabel = form.productMode === 'new' ? 'Produk baru' : 'Produk terdaftar'
  const selectedWarehouse = options.warehouse.find((row) => row.refId === form.targetWarehouseId)
  const selectedDivision = options.division.find((row) => row.refId === form.targetDivisionId)
  const destinationSummary = [selectedWarehouse?.name, selectedDivision?.name].filter(Boolean)
  const destinationMissing =
    (options.warehouse.length > 0 && !form.targetWarehouseId) ||
    (options.division.length > 0 && !form.targetDivisionId)
  const dimensionText: Record<DimensionKind, string> = {
    length: form.lengthMm,
    width: form.widthMm,
    height: form.heightMm,
    diameter: form.diameterMm,
  }
  function updateDimension(kind: DimensionKind, value: string) {
    if (kind === 'length') update('lengthMm', value)
    else if (kind === 'width') update('widthMm', value)
    else if (kind === 'height') update('heightMm', value)
    else update('diameterMm', value)
  }

  function chooseMeasureMethod(method: MeasureMethod) {
    update('measureMethod', method)
    if (method === 'manual') {
      autoMeasureRef.current = false
      setStaleMeasurements(0)
    } else {
      void refreshMeasurements()
    }
  }
  const filledDimensionCount = relevantKinds.filter(
    (kind) => dimensionText[kind].trim() !== ''
  ).length
  const dimensionsDone = relevantKinds.length > 0 && filledDimensionCount === relevantKinds.length
  const productDone =
    form.productMode === 'existing' ? Boolean(form.productId) : Boolean(form.name.trim())
  const priceNumber = Number(form.pricePerUnit.replace(',', '.'))
  const priceDone =
    form.pricePerUnit.trim() !== '' && Number.isFinite(priceNumber) && priceNumber >= 0
  const dimensionList = relevantKinds.map(dimensionLabel).join(', ')
  const productTitle =
    form.name.trim() ||
    options.product.find((row) => row.refId === form.productId)?.name ||
    'Barang baru'
  const headerTitle = itemDisplayName(productTitle, form.variantName)

  return (
    <div className="field-screen">
      <ScreenHeader
        title={headerTitle}
        subtitle={`${visit.name} · ${photoCountLabel}`}
        onBack={flushAndBack}
      />

      <div className="field-step-banner">Langkah 2 dari 3 · Isi barang yang perlu</div>

      <ol className="item-progress" aria-label="Progres barang">
        <li className={productDone ? 'is-done' : undefined}>Produk</li>
        <li className={priceDone ? 'is-done' : undefined}>Harga</li>
        <li
          className={photoReady === true || form.measureMethod === 'manual' ? 'is-done' : undefined}
        >
          Foto{form.measureMethod === 'manual' ? ' (manual)' : ''}
        </li>
        <li className={dimensionsDone ? 'is-done' : undefined}>
          Ukuran {filledDimensionCount}/{relevantKinds.length}
        </li>
        {destinationMissing && <li>Tujuan</li>}
      </ol>

      {formError && <InlineNotice tone="error">{formError}</InlineNotice>}

      <Section title="Produk" hint="Pilih produk yang sudah ada atau ketik produk baru.">
        <Field label="Pilih atau buat produk" wide as="div">
          <div className="field-choice-row">
            <button
              type="button"
              className={`field-choice${form.productMode === 'existing' ? ' is-active' : ''}`}
              onClick={() => switchMode('existing')}
            >
              Pilih produk
            </button>
            <button
              type="button"
              className={`field-choice${form.productMode === 'new' ? ' is-active' : ''}`}
              onClick={() => switchMode('new')}
            >
              Produk baru
            </button>
          </div>
        </Field>

        {form.productMode === 'existing' ? (
          <Field label="Produk" required wide error={fieldErrors.productId}>
            <input
              className="field-input"
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder="Cari nama, kode SKU, atau trade name…"
              aria-label="Cari produk"
            />
            <select
              className="field-input"
              value={form.productId}
              onChange={(event) => chooseProduct(event.target.value)}
            >
              <option value="">Pilih produk…</option>
              {filteredProducts.map((row) => (
                <option key={row.id} value={row.refId}>
                  {row.name}
                  {row.code ? ` (${row.code})` : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Nama produk" required wide error={fieldErrors.name}>
            <input
              className="field-input"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Contoh: Lampu LED 12V"
            />
          </Field>
        )}
        {form.productMode === 'new' && (
          <p className="field-note">
            Cukup nama produk. Kode, kategori, tipe, satuan, dan deskripsi ada di “Lengkapi nanti”.
          </p>
        )}

        <Field
          label="Varian barang"
          hint="Opsional. Pilih varian yang dikenal atau tambah varian baru tanpa keluar dari alur."
          wide
        >
          <select
            className="field-input"
            value={variantSelectValue}
            onChange={(event) => chooseVariant(event.target.value)}
            disabled={form.productMode === 'existing' && !form.productId}
          >
            <option value="">Tanpa varian</option>
            {variantOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.name}
                {option.code ? ` (${option.code})` : ''}
              </option>
            ))}
            <option value="__new__">+ Tambah varian baru…</option>
          </select>
        </Field>
        {customVariant && (
          <>
            <Field label="Nama varian baru" required wide error={fieldErrors.variantName}>
              <input
                className="field-input"
                value={form.variantName}
                onChange={(event) => update('variantName', event.target.value)}
                placeholder="Contoh: Merah"
              />
            </Field>
            <Field label="Kode varian" wide>
              <input
                className="field-input"
                value={form.variantCode}
                onChange={(event) => update('variantCode', event.target.value)}
                placeholder="Opsional"
              />
            </Field>
          </>
        )}
      </Section>

      <Section title="Jumlah" hint="Isi berapa banyak barang yang dibeli.">
        <Field label="Jumlah barang" required wide error={fieldErrors.qty}>
          <input
            className="field-input"
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={form.qty}
            onChange={(event) => update('qty', event.target.value)}
          />
        </Field>
      </Section>

      <Section
        title="Harga"
        hint={`Satuan mata uang ${visit.currency || 'IDR'}. Tujuan & detail lain ada di “Lengkapi nanti”.`}
      >
        <Field
          label={`Harga satuan (${visit.currency || 'IDR'})`}
          required
          wide
          error={fieldErrors.pricePerUnit}
        >
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={form.pricePerUnit}
            onChange={(event) => update('pricePerUnit', event.target.value)}
          />
        </Field>
      </Section>

      <section className="field-form__section" ref={photoSectionRef}>
        <PhotoGrid
          itemId={item.id}
          visitId={visit.id}
          ownerId={visit.ownerId}
          measureMethod={form.measureMethod}
          initialShape={initialShape}
          onPhotosChanged={handlePhotosChanged}
          onPhotoCaptured={handlePhotoCaptured}
          setError={setError}
          setNotice={setNotice}
        />
      </section>

      <section className="field-form__section item-measure-section" ref={measureSectionRef}>
        <div className="field-form__section-head">
          <h3>Ukuran (cm)</h3>
          <p>
            Wajib lengkap: {dimensionList}. Mode manual isi angka langsung; mode foto ukur dengan
            kartu acuan.
          </p>
        </div>
        <div className="field-form__grid">
          <div className="item-measure-mode">
            <span className="field-label">Metode pengukuran</span>
            <div className="field-choice-row" role="group" aria-label="Metode pengukuran">
              <button
                type="button"
                className={`field-choice${form.measureMethod === 'photo' ? ' is-active' : ''}`}
                onClick={() => chooseMeasureMethod('photo')}
              >
                Foto berkartu
              </button>
              <button
                type="button"
                className={`field-choice${form.measureMethod === 'manual' ? ' is-active' : ''}`}
                onClick={() => chooseMeasureMethod('manual')}
              >
                Manual (penggaris)
              </button>
            </div>
            <p className="field-note">
              {form.measureMethod === 'manual'
                ? 'Angka dimensi tetap wajib diisi manual. Foto ukur berkartu tidak wajib.'
                : 'Sistem menghitung ukuran dari foto berkartu acuan; angka tetap bisa dikoreksi manual.'}
            </p>
          </div>

          <div className="item-measure-cta">
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => setMeasureOpen(true)}
              disabled={photoReady === false || saving}
            >
              <Ruler size={16} /> Ukur dari foto
            </button>
            <p className="field-note">
              {form.measureMethod === 'manual'
                ? 'Mode manual: isi angka di bawah. Ukur dari foto tetap opsional bila foto lengkap.'
                : photoReady === false
                  ? 'Ambil foto wajib dulu, lalu ukur otomatis dari foto. Sementara itu angka bisa diisi manual.'
                  : 'Semua sisi bisa diukur dalam satu layar; hasil langsung mengisi kolom di bawah.'}
            </p>
          </div>

          {form.measureMethod !== 'manual' && staleMeasurements > 0 && (
            <InlineNotice tone="error">
              Foto diambil ulang sejak pengukuran terakhir. Ukur ulang agar dimensi sesuai foto.
            </InlineNotice>
          )}

          <div className={`item-dimension-grid${relevantKinds.length === 1 ? ' is-single' : ''}`}>
            {relevantKinds.map((kind) => (
              <Field
                key={kind}
                label={`${dimensionLabel(kind)} (cm)`}
                labelExtra={dimensionBadge(kind)}
                error={fieldErrors[`${kind}Mm`]}
              >
                <input
                  className="field-input"
                  type="number"
                  min="0"
                  step="0.1"
                  inputMode="decimal"
                  value={dimensionText[kind]}
                  onChange={(event) => updateDimension(kind, event.target.value)}
                />
              </Field>
            ))}
          </div>
        </div>
      </section>

      <details
        className="field-form__section field-later"
        ref={laterSectionRef}
        open={laterOpen}
        onToggle={(event) => setLaterOpen(event.currentTarget.open)}
      >
        <summary className="field-later__summary">
          <span>
            <strong>Lengkapi nanti</strong>
            <small>Tujuan, detail produk, catatan</small>
          </span>
          <span className={`field-later__state${destinationMissing ? ' is-warning' : ''}`}>
            {destinationMissing
              ? 'Tujuan belum lengkap'
              : destinationSummary.length > 0
                ? destinationSummary.join(' · ')
                : 'Tujuan opsional'}
          </span>
        </summary>

        <div className="field-later__body">
          <Section
            title="Tujuan barang"
            hint="Mengikuti tujuan pembelian; bisa diubah untuk barang ini."
          >
            <Field
              label="Gudang tujuan"
              required={options.warehouse.length > 0}
              error={fieldErrors.targetWarehouseId}
            >
              <select
                className="field-input"
                value={form.targetWarehouseId}
                onChange={(event) => update('targetWarehouseId', event.target.value)}
              >
                <option value="">
                  {options.warehouse.length > 0 ? 'Pilih gudang…' : 'Belum tersedia — pilih nanti'}
                </option>
                {options.warehouse.map((row) => (
                  <option key={row.id} value={row.refId}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Divisi tujuan"
              required={options.division.length > 0}
              error={fieldErrors.targetDivisionId}
            >
              <select
                className="field-input"
                value={form.targetDivisionId}
                onChange={(event) => update('targetDivisionId', event.target.value)}
              >
                <option value="">
                  {options.division.length > 0 ? 'Pilih divisi…' : 'Belum tersedia — pilih nanti'}
                </option>
                {options.division.map((row) => (
                  <option key={row.id} value={row.refId}>
                    {row.name}
                  </option>
                ))}
              </select>
            </Field>
            {(options.warehouse.length === 0 || options.division.length === 0) && (
              <InlineNotice tone="info">
                Tujuan barang bisa dipilih nanti saat online, sebelum pembelian dikirim.
              </InlineNotice>
            )}
          </Section>

          {form.productMode === 'new' && (
            <Section
              title="Detail produk"
              hint="Opsional, bisa dilengkapi reviewer saat persetujuan."
            >
              <Field label="Kode / SKU">
                <input
                  className="field-input"
                  value={form.code}
                  onChange={(event) => update('code', event.target.value)}
                />
              </Field>
              <Field label="Nama dagang">
                <input
                  className="field-input"
                  value={form.tradeName}
                  onChange={(event) => update('tradeName', event.target.value)}
                />
              </Field>
              {options.category.length > 0 && (
                <Field label="Kategori">
                  <select
                    className="field-input"
                    value={form.categoryId}
                    onChange={(event) => update('categoryId', event.target.value)}
                  >
                    <option value="">Pilih kategori…</option>
                    {options.category.map((row) => (
                      <option key={row.id} value={row.refId}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {options.type.length > 0 && (
                <Field label="Tipe">
                  <select
                    className="field-input"
                    value={form.typeId}
                    onChange={(event) => update('typeId', event.target.value)}
                  >
                    <option value="">Pilih tipe…</option>
                    {options.type.map((row) => (
                      <option key={row.id} value={row.refId}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {options.unit.length > 0 && (
                <Field label="Satuan">
                  <select
                    className="field-input"
                    value={form.unit}
                    onChange={(event) => update('unit', event.target.value)}
                  >
                    <option value="">Pilih satuan…</option>
                    {options.unit.map((row) => (
                      <option key={row.id} value={row.refId}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Deskripsi" wide>
                <textarea
                  className="field-input field-textarea"
                  rows={2}
                  value={form.description}
                  onChange={(event) => update('description', event.target.value)}
                />
              </Field>
            </Section>
          )}

          <Section title="Catatan barang">
            <Field label="Catatan" wide>
              <textarea
                className="field-input field-textarea"
                rows={3}
                value={form.notes}
                onChange={(event) => update('notes', event.target.value)}
                placeholder="Warna, varian, atau instruksi khusus"
              />
            </Field>
          </Section>
        </div>
      </details>

      {duplicateOpen && (
        <section className="field-form__section field-duplicate-panel" aria-label="Duplikat varian">
          <div className="field-form__section-head">
            <h3>Duplikat sebagai varian lain</h3>
            <p>
              Produk, harga, qty, catatan, dan ukuran disalin sebagai nilai awal. Foto dan bukti
              ukur varian lama tidak disalin.
            </p>
          </div>
          <div className="field-form__grid">
            <Field label="Varian tujuan" required wide>
              <select
                className="field-input"
                value={duplicateChoice}
                onChange={(event) => {
                  setDuplicateChoice(event.target.value)
                  setDuplicateError(null)
                }}
              >
                <option value="">Pilih varian…</option>
                {duplicateOptions.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.name}
                    {option.code ? ` (${option.code})` : ''}
                  </option>
                ))}
                <option value="__new__">+ Tambah varian baru…</option>
              </select>
            </Field>
            {duplicateChoice === '__new__' && (
              <>
                <Field label="Nama varian baru" required wide>
                  <input
                    className="field-input"
                    value={duplicateNewName}
                    onChange={(event) => {
                      setDuplicateNewName(event.target.value)
                      setDuplicateError(null)
                    }}
                    placeholder="Contoh: Kuning"
                  />
                </Field>
                <Field label="Kode varian" wide>
                  <input
                    className="field-input"
                    value={duplicateNewCode}
                    onChange={(event) => setDuplicateNewCode(event.target.value)}
                    placeholder="Opsional"
                  />
                </Field>
              </>
            )}
            {duplicateError && <InlineNotice tone="error">{duplicateError}</InlineNotice>}
            <div className="field-duplicate-actions">
              <button
                type="button"
                className="field-button field-duplicate-cancel"
                onClick={() => {
                  if (duplicating) return
                  setDuplicateOpen(false)
                  setDuplicateError(null)
                }}
                disabled={duplicating}
              >
                Batal
              </button>
              <button
                type="button"
                className="field-button field-button--primary"
                onClick={() => void duplicateVariant()}
                disabled={saving || duplicating}
              >
                {duplicating ? 'Menduplikasi…' : 'Buat duplikat varian'}
              </button>
            </div>
          </div>
        </section>
      )}

      <div className="field-item-actions field-item-actions--item">
        <button
          type="button"
          className="field-button field-duplicate-button"
          onClick={openDuplicate}
          disabled={saving || duplicating}
        >
          <Copy size={15} /> Duplikat sebagai varian lain
        </button>
        <button type="button" className="field-danger-link" onClick={remove}>
          <Trash2 size={15} /> Hapus barang
        </button>
      </div>

      <div className="field-sticky-actions field-sticky-actions--item">
        <button
          type="button"
          className="field-button"
          onClick={() => void saveAction('add')}
          disabled={saving}
        >
          {savingAction === 'add' ? 'Menyimpan…' : 'Simpan & tambah barang'}
        </button>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={() => void saveAction('back')}
          disabled={saving}
        >
          {savingAction === 'back' ? 'Menyimpan…' : 'Simpan barang'}
        </button>
      </div>

      {measureOpen && (
        <MeasureScreen
          item={item}
          visit={visit}
          onApply={applyMeasuredDimensions}
          onClose={closeMeasure}
          setNotice={setNotice}
        />
      )}
      {confirmDialog}
    </div>
  )
}
