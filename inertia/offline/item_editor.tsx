import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Ruler, Trash2 } from 'lucide-react'
import type { ShapeKind } from '@shared/measure/shapes'
import { cmToMm, formatCm } from '@shared/measure/units'
import { dimensionLabel, kindsForShape, type MeasureKind } from '@shared/measure/workflow'
import MeasureScreen, { type MeasureApplyPatch } from './measure_screen'
import { activeSetRows, getActiveTargetKey } from './measure_sets'
import PhotoGrid from './photo_grid'
import {
  deleteItemWithPhotos,
  listMeasurementsForItem,
  saveItem,
  saveMeasurement,
  touchVisit,
  type LocalItem,
  type LocalMeasurement,
  type LocalVisit,
  type MasterOptions,
} from './store'
import { Field, InlineNotice, ScreenHeader, Section } from './ui'

type ProductMode = 'existing' | 'new'
type DimensionKind = MeasureKind
type DimensionBadge = 'photo' | 'corrected'

type FormState = {
  productMode: ProductMode
  productId: string
  productRef: string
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
    notes: item.notes ?? '',
  }
}

function validationError(current: FormState, options: MasterOptions): string | null {
  if (current.productMode === 'existing' && !current.productId) {
    return 'Pilih produk terdaftar atau ubah ke produk baru.'
  }
  if (current.productMode === 'new' && !current.name.trim()) {
    return 'Isi nama produk baru.'
  }
  const qty = Number(current.qty.replace(',', '.'))
  if (!current.qty.trim() || !Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1) {
    return 'Qty harus bilangan bulat minimal 1.'
  }
  const price = Number(current.pricePerUnit.replace(',', '.'))
  if (!current.pricePerUnit.trim() || !Number.isFinite(price) || price < 0) {
    return 'Harga satuan wajib diisi dan tidak boleh negatif.'
  }
  if (options.warehouse.length > 0 && !current.targetWarehouseId) {
    return 'Pilih gudang tujuan barang di bagian Lengkapi nanti.'
  }
  if (options.division.length > 0 && !current.targetDivisionId) {
    return 'Pilih divisi tujuan barang di bagian Lengkapi nanti.'
  }
  return null
}

export default function ItemEditor({
  visit,
  item,
  options,
  focus,
  onSaved,
  onAddAnother,
  onDeleted,
  onBack,
  setError,
  setNotice,
}: {
  visit: LocalVisit
  item: LocalItem
  options: MasterOptions
  focus?: 'photos' | 'dimensions' | 'details'
  onSaved: (item: LocalItem) => void
  onAddAnother: () => Promise<boolean> | boolean | void
  onDeleted: () => void
  onBack: () => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(item, visit, options))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [savingAction, setSavingAction] = useState<'back' | 'add' | null>(null)
  const [laterOpen, setLaterOpen] = useState(false)
  const [photoReady, setPhotoReady] = useState<boolean | null>(null)
  const [shape, setShape] = useState<ShapeKind>('box')
  const [measureOpen, setMeasureOpen] = useState(false)
  const [staleMeasurements, setStaleMeasurements] = useState(0)
  const [measurementBadges, setMeasurementBadges] = useState<
    Partial<Record<DimensionKind, DimensionBadge>>
  >({})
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

    return {
      ...base,
      name,
      code: current.code.trim() || product?.code || null,
      productId: current.productMode === 'existing' ? current.productId || null : null,
      productRef: current.productMode === 'new' ? current.productRef : null,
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
      targetWarehouseId: current.targetWarehouseId || null,
      targetDivisionId: current.targetDivisionId || null,
      version: base.version + 1,
      dirty: true,
      syncState: 'pending',
      // eslint-disable-next-line react-hooks/purity -- timestamp dibuat saat aksi simpan
      updatedAt: Date.now(),
    }
  }

  async function persist(current: FormState) {
    const next = buildItem(current)
    await saveItem(next)
    await touchVisit(visit.id)
    await recordCorrections(next)
    itemRef.current = next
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
    setForm((current) => {
      const next = { ...current, [key]: value }
      formRef.current = next
      schedule(next)
      return next
    })
  }

  const refreshMeasurements = useCallback(async () => {
    const [rows, activeKey] = await Promise.all([
      listMeasurementsForItem(item.id),
      getActiveTargetKey(item.id),
    ])
    setStaleMeasurements(rows.filter((row) => row.stale).length)
    setMeasurementBadges(summarizeMeasurements(activeSetRows(rows, activeKey)))
  }, [item.id])

  const handlePhotosChanged = useCallback(
    (_count: number, ready?: boolean, nextShape?: ShapeKind) => {
      if (typeof ready === 'boolean') {
        setPhotoReady(ready)
        if (!ready) autoMeasureRef.current = false
      }
      if (nextShape) setShape(nextShape)
      void refreshMeasurements()
    },
    [refreshMeasurements]
  )

  const handlePhotoCaptured = useCallback(
    (readyForMeasure: boolean) => {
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
        setStaleMeasurements(rows.filter((row) => row.stale).length)
        setMeasurementBadges(summarizeMeasurements(activeSetRows(rows, activeKey)))
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [item.id])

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
      persist(formRef.current).catch(() => undefined)
    }
    // The cleanup must run only when the editor unmounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function chooseProduct(productId: string) {
    const product = options.product.find((row) => row.refId === productId)
    const categoryId = text(product?.data.categoryId)
    const typeId = text(product?.data.typeId)
    const unitId = text(product?.data.unitId)
    update('productId', productId)
    if (product) {
      setForm((current) => {
        const next: FormState = {
          ...current,
          productId,
          name: product.name,
          code: product.code ?? '',
          categoryId: categoryId || current.categoryId,
          typeId: typeId || current.typeId,
          unit: unitId || current.unit,
          tradeName: text(product.data.tradeName) || current.tradeName,
        }
        formRef.current = next
        schedule(next)
        return next
      })
    }
  }

  function switchMode(mode: ProductMode) {
    setForm((current) => {
      const next: FormState = {
        ...current,
        productMode: mode,
        productRef: mode === 'new' ? current.productRef || crypto.randomUUID() : current.productRef,
      }
      formRef.current = next
      schedule(next)
      return next
    })
  }

  async function flushAndBack() {
    if (actionInFlightRef.current) return
    cancelScheduledSave()
    skipCleanupRef.current = true
    await persist(formRef.current).catch(() => undefined)
    onBack()
  }

  async function saveAction(action: 'back' | 'add') {
    if (actionInFlightRef.current) return
    const current = formRef.current
    const invalid = validationError(current, options)
    if (invalid) {
      setFormError(invalid)
      if (invalid.includes('Lengkapi nanti')) setLaterOpen(true)
      return
    }

    actionInFlightRef.current = true
    setSaving(true)
    setSavingAction(action)
    setFormError(null)
    setError(null)
    skipCleanupRef.current = true
    cancelScheduledSave()
    try {
      const next = await persist(current)
      if (action === 'back') {
        setNotice('Barang tersimpan di perangkat.')
        onSaved(next)
        return
      }
      const photosComplete = photoReady !== false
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

  async function remove() {
    if (
      !window.confirm(
        'Hapus barang ini beserta fotonya dari draft? Salinan foto di Galeri tetap disimpan sebagai arsip.'
      )
    ) {
      return
    }
    skipCleanupRef.current = true
    cancelScheduledSave()
    try {
      await deleteItemWithPhotos(item.id)
      await touchVisit(visit.id)
      onDeleted()
    } catch {
      setError('Barang gagal dihapus.')
    }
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

  return (
    <div className="field-screen">
      <ScreenHeader
        title={item.name || 'Barang baru'}
        subtitle={`${visit.name} · ${photoCountLabel}`}
        onBack={flushAndBack}
      />

      <div className="field-step-banner">Langkah 2 dari 3 · Isi barang yang perlu</div>

      <ol className="item-progress" aria-label="Progres barang">
        <li className={productDone ? 'is-done' : undefined}>Produk</li>
        <li className={priceDone ? 'is-done' : undefined}>Harga</li>
        <li className={photoReady === true ? 'is-done' : undefined}>Foto</li>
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
          <Field label="Produk" required wide>
            <select
              className="field-input"
              value={form.productId}
              onChange={(event) => chooseProduct(event.target.value)}
            >
              <option value="">Pilih produk…</option>
              {options.product.map((row) => (
                <option key={row.id} value={row.refId}>
                  {row.name}
                  {row.code ? ` (${row.code})` : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Nama produk" required wide>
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
      </Section>

      <Section title="Jumlah" hint="Isi berapa banyak barang yang dibeli.">
        <Field label="Jumlah barang" required wide>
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
        <Field label={`Harga satuan (${visit.currency || 'IDR'})`} required wide>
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
          onPhotosChanged={handlePhotosChanged}
          onPhotoCaptured={handlePhotoCaptured}
          setError={setError}
          setNotice={setNotice}
        />
      </section>

      <section className="field-form__section item-measure-section" ref={measureSectionRef}>
        <div className="field-form__section-head">
          <h3>Ukuran (cm)</h3>
          <p>Wajib lengkap: {dimensionList}. Ukur dari foto atau ketik manual.</p>
        </div>
        <div className="field-form__grid">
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
              {photoReady === false
                ? 'Ambil foto wajib dulu, lalu ukur otomatis dari foto. Sementara itu angka bisa diisi manual.'
                : 'Semua sisi bisa diukur dalam satu layar; hasil langsung mengisi kolom di bawah.'}
            </p>
          </div>

          {staleMeasurements > 0 && (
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
            <Field label="Gudang tujuan" required={options.warehouse.length > 0}>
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
            <Field label="Divisi tujuan" required={options.division.length > 0}>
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

      <div className="field-item-actions">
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
    </div>
  )
}
