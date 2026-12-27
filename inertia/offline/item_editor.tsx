import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Plus, Timer, Trash2 } from 'lucide-react'
import { duplicateVariantSeed, itemDisplayName, variantNameKey } from '@shared/item_variant'
import { formatItemElapsed, itemSlaState, itemSlaStatusLabel } from '@shared/item_sla'
import { validateItemForm } from '@shared/purchase_validation'
import { pickDefaultDivision, pickDefaultWarehouse } from '@shared/purchase_destination'
import PhotoGrid from './photo_grid'
import { ONLINE_MODE } from './runtime'
import {
  deleteItemWithPhotos,
  recordAudit,
  saveItem,
  touchVisit,
  type LocalItem,
  type LocalVisit,
  type MasterOptions,
} from './store'
import { AlertModal, Field, ScreenHeader, Section } from './ui'
import { SearchSelect } from './search_select'
import { useConfirmDialog } from './confirm_dialog'

type ProductMode = 'existing' | 'new'

type VariantOption = {
  key: string
  variantId: string | null
  name: string
  code: string | null
  group: string | null
}

type ProductPickOption = {
  value: string
  productId: string
  variantId: string
  variantName: string
  variantCode: string
  label: string
  description: string
  keywords: string
  imageUrl: string | null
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
  notes: string
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function numberText(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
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

function initialForm(item: LocalItem, visit: LocalVisit, options: MasterOptions): FormState {
  const productMode: ProductMode = item.productId
    ? 'existing'
    : item.productRef
      ? 'new'
      : options.product.length > 0
        ? 'existing'
        : 'new'
  const defaultWarehouse = pickDefaultWarehouse(
    options.warehouse.map((row) => ({
      refId: row.refId,
      name: row.name,
      code: row.code,
      type: text(row.data.type),
    }))
  )
  const defaultDivision = pickDefaultDivision(
    options.division.map((row) => ({ refId: row.refId, name: row.name, code: row.code }))
  )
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
    targetWarehouseId: item.targetWarehouseId ?? visit.warehouseId ?? defaultWarehouse?.refId ?? '',
    targetDivisionId: item.targetDivisionId ?? visit.divisionId ?? defaultDivision?.refId ?? '',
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
  onPersisted,
  onAddAnother,
  onVariantAdded,
  onDeleted,
  onBack,
  setError,
  setNotice,
}: {
  visit: LocalVisit
  item: LocalItem
  items: LocalItem[]
  options: MasterOptions
  focus?: 'photos' | 'details'
  onSaved: (item: LocalItem) => void
  onPersisted?: (item: LocalItem) => void | Promise<void>
  onAddAnother: () => Promise<boolean> | boolean | void
  onVariantAdded: (item: LocalItem) => void
  onDeleted: () => void
  onBack: () => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(item, visit, options))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingAction, setSavingAction] = useState<
    'back' | 'add' | 'variant' | 'variantSave' | null
  >(null)
  const [laterOpen, setLaterOpen] = useState(false)
  const [variantOpen, setVariantOpen] = useState(() => focus === 'photos')
  const [autosaveState, setAutosaveState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [variantSaved, setVariantSaved] = useState(false)
  const [variantSavedLabel, setVariantSavedLabel] = useState<string | null>(null)
  const variantPhotoCountRef = useRef(0)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const { confirm, dialog: confirmDialog } = useConfirmDialog()
  const savedFormRef = useRef(form)
  const formRef = useRef(form)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const actionInFlightRef = useRef(false)
  const startedAtRef = useRef(0)
  const itemRef = useRef(item)
  const photoSectionRef = useRef<HTMLElement>(null)
  const variantSectionRef = useRef<HTMLDetailsElement>(null)
  const laterSectionRef = useRef<HTMLDetailsElement>(null)
  const variantOptions = useMemo(
    () => variantOptionsFor(form, items, options),
    [form, items, options]
  )
  const productPickOptions = useMemo<ProductPickOption[]>(() => {
    const rows: ProductPickOption[] = []
    for (const row of options.product) {
      const imageUrl = text(row.data.imageUrl) || null
      const tradeName = text(row.data.tradeName)
      const variants = variantOptionsFor(
        { productMode: 'existing', productId: row.refId, productRef: '' },
        items,
        options
      )
      rows.push({
        value: `product:${row.refId}:base`,
        productId: row.refId,
        variantId: '',
        variantName: '',
        variantCode: '',
        label: `${row.name}${row.code ? ` (${row.code})` : ''}`,
        description:
          variants.length > 0
            ? `Tanpa varian · ${variants.length} varian tersedia`
            : tradeName || 'Produk terdaftar',
        keywords: `${row.name} ${row.code ?? ''} ${tradeName}`,
        imageUrl,
      })
      for (const variant of variants) {
        rows.push({
          value: `product:${row.refId}:variant:${variant.variantId ?? 'local'}:${encodeURIComponent(variant.name)}:${encodeURIComponent(variant.code ?? '')}`,
          productId: row.refId,
          variantId: variant.variantId ?? '',
          variantName: variant.name,
          variantCode: variant.code ?? '',
          label: `${row.name} — ${variant.name}${variant.code ? ` (${variant.code})` : ''}`,
          description: [row.code, variant.code || 'Varian'].filter(Boolean).join(' · '),
          keywords: `${row.name} ${row.code ?? ''} ${tradeName} ${variant.name} ${variant.code ?? ''}`,
          imageUrl,
        })
      }
    }
    return rows
  }, [items, options])
  const selectedProductPickValue = useMemo(() => {
    if (form.productMode !== 'existing' || !form.productId) return ''
    const match = productPickOptions.find(
      (option) =>
        option.productId === form.productId &&
        (form.variantId
          ? option.variantId === form.variantId
          : form.variantName
            ? variantNameKey(option.variantName) === variantNameKey(form.variantName)
            : option.variantName === '')
    )
    return match?.value ?? ''
  }, [form.productId, form.variantId, form.variantName, form.productMode, productPickOptions])
  const selectedVariantOption = useMemo(
    () =>
      variantOptions.find(
        (option) =>
          (form.variantId && option.variantId === form.variantId) ||
          (form.variantName && variantNameKey(option.name) === variantNameKey(form.variantName))
      ),
    [form.variantId, form.variantName, variantOptions]
  )
  const selectedVariantKey =
    selectedVariantOption?.key ?? (form.variantName ? `name:${form.variantName}` : '')
  const variantSelectOptions = useMemo(() => {
    const rows = variantOptions.map((option) => ({
      value: option.key,
      label: `${option.name}${option.code ? ` (${option.code})` : ''}`,
      description: option.variantId ? 'Varian tersimpan' : 'Varian lokal',
    }))
    if (
      form.variantName &&
      !variantOptions.some(
        (option) => variantNameKey(option.name) === variantNameKey(form.variantName)
      )
    ) {
      rows.push({
        value: `name:${form.variantName}`,
        label: `${form.variantName}${form.variantCode ? ` (${form.variantCode})` : ''}`,
        description: 'Varian baru',
      })
    }
    return rows
  }, [form.variantCode, form.variantName, variantOptions])

  useEffect(() => {
    itemRef.current = item
  }, [item])

  useEffect(() => {
    startedAtRef.current = Date.now()
    const timer = window.setInterval(() => {
      if (!startedAtRef.current) return
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [item.id])

  useEffect(() => {
    if (!focus) return
    let scrollFrame = 0
    const frame = window.setTimeout(() => {
      if (focus === 'details') setLaterOpen(true)
      scrollFrame = window.setTimeout(() => {
        const target = focus === 'photos' ? variantSectionRef.current : laterSectionRef.current
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 80)
    }, 0)
    return () => {
      window.clearTimeout(frame)
      window.clearTimeout(scrollFrame)
    }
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
      targetWarehouseId: current.targetWarehouseId || null,
      targetDivisionId: current.targetDivisionId || null,
      version: base.version + 1,
      dirty: true,
      syncState: 'pending',
      updatedAt: Date.now(),
    }
  }

  async function persist(current: FormState) {
    const next = buildItem(current)
    await saveItem(next)
    await touchVisit(visit.id)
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
      setAutosaveState('saving')
      persist(current)
        .then(() => {
          if (!timerRef.current && sameForm(formRef.current, current)) {
            setAutosaveState('saved')
          }
        })
        .catch(() => {
          setAutosaveState('idle')
          setError('Perubahan barang gagal disimpan.')
        })
    }, 600)
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (key === 'variantCode') setVariantSaved(false)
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

  function applyProductPick(option: ProductPickOption | undefined) {
    if (!option) return
    const product = options.product.find((row) => row.refId === option.productId)
    const current = formRef.current
    const variantChanged =
      current.variantId !== option.variantId ||
      variantNameKey(current.variantName) !== variantNameKey(option.variantName)
    const next: FormState = {
      ...current,
      productId: option.productId,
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
      variantId: option.variantId,
      variantName: option.variantName,
      variantCode: option.variantCode,
    }
    formRef.current = next
    setForm(next)
    if (variantChanged) setVariantSaved(false)
    schedule(next)
  }

  function chooseProductPick(pickValue: string) {
    applyProductPick(productPickOptions.find((row) => row.value === pickValue))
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
    if (modeChanged) setVariantSaved(false)
    schedule(next)
  }

  function createNewProduct(query: string) {
    const current = formRef.current
    const next: FormState = {
      ...current,
      productMode: 'new',
      productRef:
        current.productMode === 'new' && current.productRef
          ? current.productRef
          : crypto.randomUUID(),
      productId: '',
      name: query.trim(),
      code: '',
      tradeName: '',
      description: '',
      categoryId: '',
      typeId: '',
      typeName: '',
      unit: '',
      variantId: '',
      variantName: '',
      variantCode: '',
    }
    formRef.current = next
    setForm(next)
    setVariantSaved(false)
    schedule(next)
  }

  function chooseVariant(key: string) {
    const current = formRef.current
    const option = variantOptions.find((row) => row.key === key)
    const next: FormState = option
      ? {
          ...current,
          variantId: option.variantId ?? '',
          variantName: option.name,
          variantCode: option.code ?? '',
        }
      : {
          ...current,
          variantId: '',
          variantName: '',
          variantCode: '',
        }
    formRef.current = next
    setForm(next)
    setVariantSaved(false)
    schedule(next)
  }

  function createVariant(query: string) {
    const current = formRef.current
    const next: FormState = {
      ...current,
      variantId: '',
      variantName: query.trim(),
      variantCode: '',
    }
    formRef.current = next
    setForm(next)
    setVariantSaved(false)
    schedule(next)
  }

  const handleVariantPhotosChanged = useCallback((count: number) => {
    if (count === variantPhotoCountRef.current) return
    variantPhotoCountRef.current = count
    setVariantSaved(false)
  }, [])

  async function saveVariant() {
    if (saving || actionInFlightRef.current) return
    const current = formRef.current
    if (!current.variantName.trim()) return
    actionInFlightRef.current = true
    setSaving(true)
    setSavingAction('variantSave')
    setError(null)
    cancelScheduledSave()
    try {
      const saved = await persist(current)
      await onPersisted?.(saved)
      const savedLabel = `${current.variantName}${current.variantCode ? ` (${current.variantCode})` : ''}`
      setVariantSaved(true)
      setAutosaveState('saved')
      setVariantSavedLabel(savedLabel)
      setNotice(`Varian ${savedLabel} tersimpan.`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Varian gagal disimpan.')
    } finally {
      actionInFlightRef.current = false
      setSaving(false)
      setSavingAction(null)
    }
  }

  async function addAnotherVariant() {
    if (saving || actionInFlightRef.current) return
    const current = formRef.current
    if (!current.variantName.trim()) return
    actionInFlightRef.current = true
    setSaving(true)
    setSavingAction('variant')
    setError(null)
    cancelScheduledSave()
    skipCleanupRef.current = true
    try {
      const source = await persist(current)
      const seed = duplicateVariantSeed(source, {
        variantId: null,
        variantName: null,
        variantCode: null,
        variantGroup: source.variantGroup ?? source.name,
      })
      const added: LocalItem = {
        id: crypto.randomUUID(),
        ...seed,
        version: 1,
        dirty: true,
        syncState: 'pending',
        syncError: null,
        conflictServer: null,
        updatedAt: Date.now(),
      }
      await saveItem(added)
      await touchVisit(visit.id)
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: visit.id,
        entityId: added.id,
        type: 'item_created',
        summary: `Baris varian baru untuk ${itemDisplayName(source.name, source.variantName)} dibuat.`,
      })
      void onPersisted?.(added)
      setNotice(
        'Varian sebelumnya tersimpan otomatis. Pilih varian berikutnya untuk barang varian baru.'
      )
      onVariantAdded(added)
    } catch (caught) {
      actionInFlightRef.current = false
      skipCleanupRef.current = false
      setError(caught instanceof Error ? caught.message : 'Varian baru gagal dibuat.')
    } finally {
      setSaving(false)
      setSavingAction(null)
    }
  }

  async function flushAndBack() {
    if (actionInFlightRef.current) return
    cancelScheduledSave()
    skipCleanupRef.current = true
    if (!sameForm(formRef.current, savedFormRef.current)) {
      const saved = await persist(formRef.current).catch(() => null)
      if (saved) void onPersisted?.(saved)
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
      setFormError([...new Set(issues.map((issue) => issue.message))].join('\n'))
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
      const elapsedAtSave = startedAtRef.current
        ? Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000))
        : elapsedSeconds
      const next = await persist(current)
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: visit.id,
        entityId: next.id,
        type: createdBefore ? 'item_created' : 'item_updated',
        summary: `${itemDisplayName(next.name, next.variantName)} disimpan (${formatItemElapsed(elapsedAtSave)} · ${itemSlaStatusLabel(elapsedAtSave)}).`,
      })
      await onPersisted?.(next)
      if (action === 'back') {
        setNotice('Barang tersimpan.')
        onSaved(next)
        return
      }
      setNotice('Barang tersimpan. Siap menambah barang berikutnya.')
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
        'Barang beserta fotonya akan dihapus dari pembelian ini. Salinan foto di Galeri tetap disimpan sebagai arsip.',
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
  const slaState = itemSlaState(elapsedSeconds)
  const slaLabel = itemSlaStatusLabel(elapsedSeconds)
  const elapsedLabel = formatItemElapsed(elapsedSeconds)
  const productDone =
    form.productMode === 'existing' ? Boolean(form.productId) : Boolean(form.name.trim())
  const variantContextReady = productDone
  const priceNumber = Number(form.pricePerUnit.replace(',', '.'))
  const priceDone =
    form.pricePerUnit.trim() !== '' && Number.isFinite(priceNumber) && priceNumber >= 0
  const productTitle =
    form.name.trim() ||
    options.product.find((row) => row.refId === form.productId)?.name ||
    'Barang baru'
  const activeProductName =
    form.productMode === 'existing'
      ? (options.product.find((row) => row.refId === form.productId)?.name ?? '')
      : form.name.trim()
  const headerTitle = itemDisplayName(productTitle, form.variantName)

  return (
    <div className="field-screen">
      <ScreenHeader
        title={headerTitle}
        subtitle={`${visit.name} · ${photoCountLabel}`}
        onBack={flushAndBack}
        hideTitle
      />

      <div className="field-step-banner">Langkah 2 dari 3 · Isi barang yang perlu</div>

      <div className={`item-sla is-${slaState}`} data-sla-state={slaState} role="status">
        <span className="item-sla__target">
          <Timer size={14} aria-hidden="true" /> Target cepat 30–60 dtk/barang
        </span>
        <strong>{elapsedLabel}</strong>
        <span className="item-sla__status">{slaLabel}</span>
      </div>

      <ol className="item-progress" aria-label="Progres barang">
        <li className={productDone ? 'is-done' : undefined}>Produk</li>
        <li className={priceDone ? 'is-done' : undefined}>Harga</li>
        <li className={form.variantName ? 'is-done' : undefined}>Varian (opsional)</li>
      </ol>

      <Section
        title="Produk"
        hint="Cari lalu pilih produk/SKU terdaftar, atau tambah produk baru dari pencarian."
      >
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
            <SearchSelect
              value={selectedProductPickValue}
              options={productPickOptions}
              onChange={chooseProductPick}
              placeholder="Cari atau pilih produk…"
              searchPlaceholder="Cari produk atau SKU…"
              ariaLabel="Cari produk"
              emptyText="Produk tidak ditemukan — ketik untuk menambah produk baru"
              createLabel={(query) => `+ Tambah produk/SKU baru “${query}”`}
              onCreate={createNewProduct}
            />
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
          <p className="field-note">Detail lain ada di Varian dan “Lengkapi nanti”.</p>
        )}
      </Section>

      <section className="field-form__section" ref={photoSectionRef}>
        <PhotoGrid
          itemId={item.id}
          visitId={visit.id}
          ownerId={visit.ownerId}
          scope="product"
          title="Foto Produk"
          description="Opsional · 7 format"
          hint={ONLINE_MODE ? 'Tersimpan di server.' : 'Foto tersimpan di perangkat.'}
          onPersisted={() => onPersisted?.(itemRef.current)}
          setError={setError}
          setNotice={setNotice}
        />
      </section>

      <div className="field-amount-row">
        <Section title="Jumlah">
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

        <Section title="Harga">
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
      </div>

      <details
        className="field-form__section field-variant-section"
        ref={variantSectionRef}
        open={variantOpen}
        onToggle={(event) => setVariantOpen(event.currentTarget.open)}
      >
        <summary className="field-later__summary field-variant-summary">
          <span>
            <strong>Varian</strong>
            <small>Opsional · foto terpisah</small>
          </span>
          <span className="field-variant-summary__meta">
            <span className={`field-later__state${form.variantName ? '' : ' is-muted'}`}>
              {form.variantName
                ? `${form.variantName}${form.variantCode ? ` (${form.variantCode})` : ''}`
                : variantContextReady
                  ? 'Tanpa varian'
                  : 'Opsional'}
            </span>
            <ChevronDown size={16} className="field-variant-summary__chevron" aria-hidden="true" />
          </span>
        </summary>
        {variantOpen && (
          <div className="field-later__body field-variant-body">
            <div className="field-form__grid">
              <div className="field-variant-step">
                <span className="field-variant-step__num" aria-hidden="true">
                  1
                </span>
                <strong>Tambah / pilih varian</strong>
              </div>

              {variantContextReady ? (
                <div className="field-variant-fields">
                  <Field label={activeProductName ? `Varian · ${activeProductName}` : 'Varian'}>
                    <SearchSelect
                      value={selectedVariantKey}
                      options={variantSelectOptions}
                      onChange={chooseVariant}
                      placeholder="Pilih varian…"
                      searchPlaceholder="Cari atau ketik varian baru…"
                      ariaLabel="Pilih varian produk"
                      emptyText="Belum ada varian — ketik untuk membuat baru"
                      clearable
                      createLabel={(query) => `+ Buat varian baru “${query}”`}
                      onCreate={createVariant}
                    />
                  </Field>
                  <Field label="Kode varian (opsional)">
                    <input
                      className="field-input"
                      value={form.variantCode}
                      onChange={(event) => update('variantCode', event.target.value)}
                      placeholder="Contoh: MERAH-1"
                      disabled={!form.variantName}
                    />
                  </Field>
                </div>
              ) : (
                <p className="field-note field-variant-context-note">
                  Pilih produk di bagian Produk di atas dulu.
                </p>
              )}
              {variantContextReady && !form.variantName && (
                <p className="field-variant-empty-note">
                  Belum ada varian dipilih. Pilih dari daftar atau ketik nama baru.
                </p>
              )}

              {form.variantName ? (
                <>
                  <div className="field-variant-step">
                    <span className="field-variant-step__num" aria-hidden="true">
                      2
                    </span>
                    <strong>Ambil gambar varian</strong>
                  </div>
                  <div className="field-variant-photos">
                    <PhotoGrid
                      itemId={item.id}
                      visitId={visit.id}
                      ownerId={visit.ownerId}
                      scope="variant"
                      title="Foto Varian"
                      description={
                        form.variantCode
                          ? `Opsional · ${form.variantName} (${form.variantCode})`
                          : `Opsional · ${form.variantName}`
                      }
                      hint="Terpisah dari foto produk."
                      onPersisted={() => onPersisted?.(itemRef.current)}
                      onPhotosChanged={handleVariantPhotosChanged}
                      setError={setError}
                      setNotice={setNotice}
                    />
                  </div>
                  <div className="field-variant-next">
                    <div className="field-variant-next__status">
                      <span className="field-variant-step__num" aria-hidden="true">
                        3
                      </span>
                      <span>
                        <strong>Simpan varian</strong>
                        <small role="status">
                          {savingAction === 'variantSave'
                            ? 'Menyimpan…'
                            : variantSaved
                              ? 'Varian tersimpan.'
                              : 'Belum disimpan'}
                        </small>
                      </span>
                    </div>
                    <div className="field-variant-next__actions">
                      <button
                        type="button"
                        className="field-button field-button--primary field-variant-next__button"
                        onClick={() => void saveVariant()}
                        disabled={saving || variantSaved}
                      >
                        {savingAction === 'variantSave'
                          ? 'Menyimpan…'
                          : variantSaved
                            ? 'Tersimpan'
                            : 'Simpan varian'}
                      </button>
                      <button
                        type="button"
                        className="field-button field-variant-next__button"
                        onClick={() => void addAnotherVariant()}
                        disabled={saving || !variantSaved}
                        title={
                          !variantSaved
                            ? 'Simpan varian dulu sebelum menambah varian lain'
                            : undefined
                        }
                      >
                        <Plus size={15} />
                        {savingAction === 'variant' ? 'Menyiapkan…' : 'Tambah varian lain'}
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </details>
      <details
        className="field-form__section field-later"
        ref={laterSectionRef}
        open={laterOpen}
        onToggle={(event) => setLaterOpen(event.currentTarget.open)}
      >
        <summary className="field-later__summary">
          <span>
            <strong>Lengkapi nanti</strong>
            <small>Detail produk, catatan (opsional)</small>
          </span>
          <span className="field-later__state">Semua opsional</span>
        </summary>

        <div className="field-later__body">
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
                  <SearchSelect
                    value={form.categoryId}
                    options={options.category.map((row) => ({ value: row.refId, label: row.name }))}
                    onChange={(value) => update('categoryId', value)}
                    placeholder="Pilih kategori…"
                    searchPlaceholder="Cari kategori…"
                    ariaLabel="Kategori"
                    clearable
                  />
                </Field>
              )}
              {options.type.length > 0 && (
                <Field label="Tipe">
                  <SearchSelect
                    value={form.typeId}
                    options={options.type.map((row) => ({ value: row.refId, label: row.name }))}
                    onChange={(value) => update('typeId', value)}
                    placeholder="Pilih tipe…"
                    searchPlaceholder="Cari tipe…"
                    ariaLabel="Tipe"
                    clearable
                  />
                </Field>
              )}
              {options.unit.length > 0 && (
                <Field label="Satuan">
                  <SearchSelect
                    value={form.unit}
                    options={options.unit.map((row) => ({ value: row.refId, label: row.name }))}
                    onChange={(value) => update('unit', value)}
                    placeholder="Pilih satuan…"
                    searchPlaceholder="Cari satuan…"
                    ariaLabel="Satuan"
                    clearable
                  />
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

      <div className="field-item-actions field-item-actions--item">
        <button type="button" className="field-danger-link" onClick={remove}>
          <Trash2 size={15} /> Hapus barang
        </button>
      </div>

      <p
        className={`field-autosave-note${autosaveState === 'saving' ? ' is-saving' : ''}`}
        role="status"
      >
        {autosaveState === 'saving'
          ? 'Menyimpan perubahan…'
          : 'Tersimpan otomatis. Tekan Selesai jika sudah selesai.'}
      </p>

      <div className="field-sticky-actions field-sticky-actions--item">
        <button
          type="button"
          className="field-button"
          onClick={() => void saveAction('add')}
          disabled={saving}
        >
          {savingAction === 'add' ? 'Menyelesaikan…' : 'Selesai & tambah barang'}
        </button>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={() => void saveAction('back')}
          disabled={saving}
        >
          {savingAction === 'back' ? 'Menyelesaikan…' : 'Selesai'}
        </button>
      </div>

      {formError && (
        <AlertModal
          title="Perlu dilengkapi"
          tone="warning"
          message={formError}
          onClose={() => setFormError(null)}
        />
      )}
      {variantSavedLabel && (
        <AlertModal
          className="field-variant-saved-dialog"
          title="Varian tersimpan"
          tone="success"
          message={`Varian ${variantSavedLabel} sudah tercatat pada barang ini.`}
          primaryLabel="Tambah varian lain"
          onPrimary={() => {
            setVariantSavedLabel(null)
            void addAnotherVariant()
          }}
          secondaryLabel="Tutup"
          onSecondary={() => setVariantSavedLabel(null)}
          onClose={() => setVariantSavedLabel(null)}
        />
      )}
      {confirmDialog}
    </div>
  )
}
