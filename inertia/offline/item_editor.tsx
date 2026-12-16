import { useCallback, useEffect, useRef, useState } from 'react'
import { Ruler, Trash2 } from 'lucide-react'
import { cmToMm, formatCm } from '@shared/measure/units'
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
type DimensionKind = 'length' | 'width' | 'height' | 'diameter'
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

function initialForm(item: LocalItem, options: MasterOptions): FormState {
  return {
    productMode: item.productId || options.product.length > 0 ? 'existing' : 'new',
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
    pricePerUnit: numberText(item.pricePerUnit),
    targetWarehouseId: item.targetWarehouseId ?? '',
    targetDivisionId: item.targetDivisionId ?? '',
    lengthMm: cmTextFromMm(item.lengthMm),
    widthMm: cmTextFromMm(item.widthMm),
    heightMm: cmTextFromMm(item.heightMm),
    diameterMm: cmTextFromMm(item.diameterMm),
    notes: item.notes ?? '',
  }
}

export default function ItemEditor({
  visit,
  item,
  options,
  onSaved,
  onDeleted,
  onBack,
  setError,
  setNotice,
}: {
  visit: LocalVisit
  item: LocalItem
  options: MasterOptions
  onSaved: (item: LocalItem) => void
  onDeleted: () => void
  onBack: () => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(item, options))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [showProductDetails, setShowProductDetails] = useState(false)
  const [measureOpen, setMeasureOpen] = useState(false)
  const [staleMeasurements, setStaleMeasurements] = useState(0)
  const [measurementBadges, setMeasurementBadges] = useState<
    Partial<Record<DimensionKind, DimensionBadge>>
  >({})
  const formRef = useRef(form)
  const timerRef = useRef<number | null>(null)
  const skipCleanupRef = useRef(false)
  const itemRef = useRef(item)

  useEffect(() => {
    itemRef.current = item
  }, [item])

  function buildItem(current: FormState): LocalItem {
    const base = itemRef.current
    const product = options.product.find((row) => row.refId === current.productId)
    const name =
      current.name.trim() ||
      product?.name ||
      (current.productMode === 'new' ? 'Produk baru' : 'Item baru')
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
      persist(current).catch(() => setError('Perubahan item gagal disimpan.'))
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
    cancelScheduledSave()
    skipCleanupRef.current = true
    await persist(formRef.current).catch(() => undefined)
    onBack()
  }

  async function saveAndBack() {
    if (form.productMode === 'existing' && !form.productId) {
      setFormError('Pilih produk existing atau ubah ke produk baru.')
      return
    }
    if (!form.name.trim() && form.productMode === 'new') {
      setFormError('Isi nama produk baru.')
      return
    }
    if (options.warehouse.length > 0 && !form.targetWarehouseId) {
      setFormError('Pilih gudang tujuan item.')
      return
    }
    if (options.division.length > 0 && !form.targetDivisionId) {
      setFormError('Pilih divisi tujuan item.')
      return
    }

    setSaving(true)
    setFormError(null)
    setError(null)
    skipCleanupRef.current = true
    cancelScheduledSave()
    try {
      const next = await persist(formRef.current)
      setNotice('Item tersimpan di perangkat.')
      onSaved(next)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Item gagal disimpan.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!window.confirm('Hapus item ini beserta fotonya?')) return
    skipCleanupRef.current = true
    cancelScheduledSave()
    try {
      await deleteItemWithPhotos(item.id)
      await touchVisit(visit.id)
      onDeleted()
    } catch {
      setError('Item gagal dihapus.')
    }
  }

  const photoCountLabel = form.productMode === 'new' ? 'Produk baru' : 'Produk existing'

  return (
    <div className="field-screen">
      <ScreenHeader
        title={item.name || 'Item baru'}
        subtitle={`${visit.name} · ${photoCountLabel}`}
        onBack={flushAndBack}
      />

      {formError && <InlineNotice tone="error">{formError}</InlineNotice>}

      <Section title="Produk" hint="Pilih produk master atau buat kandidat produk baru.">
        <Field label="Sumber produk" wide as="div">
          <div className="field-choice-row">
            <button
              type="button"
              className={`field-choice${form.productMode === 'existing' ? ' is-active' : ''}`}
              onClick={() => switchMode('existing')}
            >
              Produk existing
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
          <>
            <Field label="Nama produk" required wide>
              <input
                className="field-input"
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="Contoh: Lampu LED 12V"
              />
            </Field>

            <button
              type="button"
              className="field-link-button"
              onClick={() => setShowProductDetails((current) => !current)}
            >
              {showProductDetails ? 'Sembunyikan detail produk' : 'Detail produk (opsional)'}
            </button>

            {showProductDetails && (
              <>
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
              </>
            )}

            <p className="field-note">
              Cukup nama produk. Kode, kategori, tipe, satuan, dan dimensi bisa dilengkapi reviewer
              saat persetujuan master data.
            </p>
          </>
        )}
      </Section>

      <Section title="Harga dan jumlah" hint="Qty harus bilangan bulat.">
        <Field label="Qty" required>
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
        <Field label={`Harga satuan (${visit.currency || 'IDR'})`} required>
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
        <Field label="Gudang tujuan" required={options.warehouse.length > 0}>
          <select
            className="field-input"
            value={form.targetWarehouseId}
            onChange={(event) => update('targetWarehouseId', event.target.value)}
          >
            <option value="">
              {options.warehouse.length > 0 ? 'Pilih gudang…' : 'Belum ada master — pilih nanti'}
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
              {options.division.length > 0 ? 'Pilih divisi…' : 'Belum ada master — pilih nanti'}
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
            Tujuan item bisa dipilih nanti saat online, sebelum finalisasi.
          </InlineNotice>
        )}
      </Section>

      <Section
        title="Dimensi (cm)"
        hint="Opsional saat mencatat. Satuan cm. Finalisasi menunggu diameter, atau panjang + lebar + tinggi."
      >
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={() => setMeasureOpen(true)}
        >
          <Ruler size={16} /> Ukur dari foto
        </button>

        {staleMeasurements > 0 && (
          <InlineNotice tone="error">
            Foto diambil ulang sejak pengukuran terakhir. Ukur ulang agar dimensi sesuai foto.
          </InlineNotice>
        )}

        <Field label="Diameter (cm)" labelExtra={dimensionBadge('diameter')}>
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={form.diameterMm}
            onChange={(event) => update('diameterMm', event.target.value)}
          />
        </Field>
        <Field label="Panjang (cm)" labelExtra={dimensionBadge('length')}>
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={form.lengthMm}
            onChange={(event) => update('lengthMm', event.target.value)}
          />
        </Field>
        <Field label="Lebar (cm)" labelExtra={dimensionBadge('width')}>
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={form.widthMm}
            onChange={(event) => update('widthMm', event.target.value)}
          />
        </Field>
        <Field label="Tinggi (cm)" labelExtra={dimensionBadge('height')}>
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={form.heightMm}
            onChange={(event) => update('heightMm', event.target.value)}
          />
        </Field>
      </Section>

      <section className="field-form__section">
        <PhotoGrid
          itemId={item.id}
          visitId={visit.id}
          ownerId={visit.ownerId}
          onPhotosChanged={refreshMeasurements}
          setError={setError}
          setNotice={setNotice}
        />
      </section>

      <Section title="Catatan item">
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

      <div className="field-item-actions">
        <button type="button" className="field-danger-link" onClick={remove}>
          <Trash2 size={15} /> Hapus item
        </button>
      </div>

      <div className="field-sticky-actions">
        <button type="button" className="field-button" onClick={flushAndBack}>
          Kembali
        </button>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={saveAndBack}
          disabled={saving}
        >
          {saving ? 'Menyimpan…' : 'Simpan & kembali'}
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
