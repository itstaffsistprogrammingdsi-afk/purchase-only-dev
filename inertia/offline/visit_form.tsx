import { useMemo, useState } from 'react'
import { currencyOptions } from '@shared/currencies'
import { saveVisit, type LocalVisit, type MasterOptions } from './store'
import { Field, InlineNotice, ScreenHeader, Section } from './ui'

type BatchMode = 'existing' | 'new'
type SupplierMode = 'existing' | 'new'

type FormState = {
  name: string
  batchMode: BatchMode
  batchId: string
  batchNumber: string
  purchaseType: 'import' | 'local'
  countries: string
  departureDate: string
  targetCbm: string
  supplierMode: SupplierMode
  supplierId: string
  supplierName: string
  supplierCity: string
  supplierPhone: string
  supplierAddress: string
  supplierInvoiceNumber: string
  invoiceDate: string
  dueDate: string
  currency: string
  exchangeRate: string
  warehouseId: string
  divisionId: string
  notes: string
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function numberText(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

function numberOrNull(value: string) {
  const parsed = Number(value.replace(',', '.'))
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : null
}

function trimOrNull(value: string) {
  const trimmed = value.trim()
  return trimmed || null
}

function parseCountries(value: string) {
  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((code) => code.trim().toUpperCase())
        .filter((code) => /^[A-Z]{3}$/.test(code))
    ),
  ]
}

function initialForm(visit: LocalVisit, options: MasterOptions): FormState {
  const batchMode =
    visit.purchaseBatchId || (!visit.batchNumber && options.batch.length > 0) ? 'existing' : 'new'
  const supplierMode =
    visit.supplierId || (!visit.supplierName && options.supplier.length > 0) ? 'existing' : 'new'

  return {
    name: visit.name,
    batchMode,
    batchId: visit.purchaseBatchId ?? '',
    batchNumber: visit.batchNumber ?? '',
    purchaseType: visit.purchaseType,
    countries: visit.countries.join(', '),
    departureDate: visit.departureDate?.slice(0, 10) ?? '',
    targetCbm: numberText(visit.targetCbm),
    supplierMode,
    supplierId: visit.supplierId ?? '',
    supplierName: visit.supplierName ?? '',
    supplierCity: visit.supplierCity ?? '',
    supplierPhone: visit.supplierPhone ?? '',
    supplierAddress: visit.supplierAddress ?? '',
    supplierInvoiceNumber: visit.supplierInvoiceNumber ?? '',
    invoiceDate: visit.invoiceDate?.slice(0, 10) ?? '',
    dueDate: visit.dueDate?.slice(0, 10) ?? '',
    currency: visit.currency || 'IDR',
    exchangeRate: numberText(visit.exchangeRate),
    warehouseId:
      visit.warehouseId ?? (options.warehouse.length === 1 ? options.warehouse[0].refId : ''),
    divisionId:
      visit.divisionId ?? (options.division.length === 1 ? options.division[0].refId : ''),
    notes: visit.notes ?? '',
  }
}

export default function VisitForm({
  visit,
  options,
  isNew,
  onSaved,
  onCancel,
  setError,
}: {
  visit: LocalVisit
  options: MasterOptions
  isNew: boolean
  onSaved: (visit: LocalVisit) => void
  onCancel: () => void
  setError: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(visit, options))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const selectedBatch = useMemo(
    () => options.batch.find((row) => row.refId === form.batchId),
    [options.batch, form.batchId]
  )
  const selectedSupplier = useMemo(
    () => options.supplier.find((row) => row.refId === form.supplierId),
    [options.supplier, form.supplierId]
  )
  const selectedWarehouse = useMemo(
    () => options.warehouse.find((row) => row.refId === form.warehouseId),
    [options.warehouse, form.warehouseId]
  )
  const selectedDivision = useMemo(
    () => options.division.find((row) => row.refId === form.divisionId),
    [options.division, form.divisionId]
  )

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function chooseBatch(batchId: string) {
    const batch = options.batch.find((row) => row.refId === batchId)
    setForm((current) => ({
      ...current,
      batchId,
      batchNumber: batch?.name ?? current.batchNumber,
      purchaseType:
        text(batch?.data.purchaseType) === 'import'
          ? 'import'
          : text(batch?.data.purchaseType) === 'local'
            ? 'local'
            : current.purchaseType,
      countries:
        Array.isArray(batch?.data.countries) && batch.data.countries.length > 0
          ? batch.data.countries.join(', ')
          : current.countries,
      departureDate: text(batch?.data.departureDate).slice(0, 10) || current.departureDate,
      exchangeRate: numberText(batch?.data.exchangeRate) || current.exchangeRate,
    }))
  }

  function chooseSupplier(supplierId: string) {
    const supplier = options.supplier.find((row) => row.refId === supplierId)
    setForm((current) => ({
      ...current,
      supplierId,
      supplierName: supplier?.name ?? current.supplierName,
      supplierCity: text(supplier?.data.city) || current.supplierCity,
      supplierPhone: current.supplierPhone,
    }))
  }

  async function submit() {
    const errors: string[] = []
    if (!form.name.trim()) errors.push('Judul pembelian wajib diisi.')
    if (form.batchMode === 'existing' && !form.batchId) errors.push('Pilih batch.')
    if (form.batchMode === 'new' && !form.batchNumber.trim()) errors.push('Isi nomor batch baru.')
    if (form.purchaseType === 'import' && parseCountries(form.countries).length === 0) {
      errors.push('Batch impor membutuhkan minimal satu kode negara 3 huruf.')
    }
    if (form.supplierMode === 'existing' && !form.supplierId) errors.push('Pilih supplier.')
    if (form.supplierMode === 'new' && !form.supplierName.trim()) {
      errors.push('Isi nama supplier baru.')
    }
    if (options.warehouse.length > 0 && !form.warehouseId) {
      errors.push('Pilih gudang tujuan default.')
    }
    if (options.division.length > 0 && !form.divisionId) {
      errors.push('Pilih divisi tujuan default.')
    }

    if (errors.length > 0) {
      setFormError(errors[0])
      return
    }

    setSaving(true)
    setFormError(null)
    setError(null)

    try {
      const batchNumber =
        form.batchMode === 'existing'
          ? (selectedBatch?.name ?? trimOrNull(form.batchNumber))
          : trimOrNull(form.batchNumber)
      const supplierName =
        form.supplierMode === 'existing'
          ? (selectedSupplier?.name ?? trimOrNull(form.supplierName))
          : trimOrNull(form.supplierName)

      const next: LocalVisit = {
        ...visit,
        name: form.name.trim(),
        supplierId: form.supplierMode === 'existing' ? form.supplierId || null : null,
        supplierName,
        supplierCity:
          form.supplierMode === 'existing'
            ? text(selectedSupplier?.data.city) || null
            : trimOrNull(form.supplierCity),
        supplierAddress: trimOrNull(form.supplierAddress),
        supplierPhone: trimOrNull(form.supplierPhone),
        purchaseBatchId: form.batchMode === 'existing' ? form.batchId || null : null,
        batchNumber,
        purchaseType: form.purchaseType,
        countries: parseCountries(form.countries),
        departureDate: trimOrNull(form.departureDate),
        targetCbm: numberOrNull(form.targetCbm),
        supplierInvoiceNumber: trimOrNull(form.supplierInvoiceNumber),
        invoiceDate: trimOrNull(form.invoiceDate),
        dueDate: trimOrNull(form.dueDate),
        currency: form.currency || 'IDR',
        exchangeRate: numberOrNull(form.exchangeRate),
        warehouseId: form.warehouseId || null,
        warehouseName: selectedWarehouse?.name ?? null,
        divisionId: form.divisionId || null,
        divisionName: selectedDivision?.name ?? null,
        notes: trimOrNull(form.notes),
        version: isNew ? 1 : visit.version + 1,
        dirty: true,
        syncState: 'pending',
        updatedAt: Date.now(),
      }

      await saveVisit(next)
      onSaved(next)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Gagal menyimpan pembelian.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="field-screen">
      <ScreenHeader
        title={isNew ? 'Pembelian baru' : 'Ubah pembelian'}
        subtitle="Isi data utama dulu, sisanya bisa dilengkapi nanti."
        onBack={onCancel}
      />

      <div className="field-step-banner">Langkah 1 dari 3 · Isi data pembelian</div>

      {formError && <InlineNotice tone="error">{formError}</InlineNotice>}

      <Section title="Data pembelian" hint="Judul singkat yang mudah dikenali di daftar.">
        <Field label="Judul pembelian" required wide>
          <input
            className="field-input"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Contoh: Beli lampu di Toko A"
            autoFocus
          />
        </Field>
      </Section>

      <Section title="Batch" hint="Pilih batch yang sudah ada atau buat batch baru.">
        <Field label="Pilih atau buat batch" wide as="div">
          <div className="field-choice-row">
            <button
              type="button"
              className={`field-choice${form.batchMode === 'existing' ? ' is-active' : ''}`}
              onClick={() => update('batchMode', 'existing')}
            >
              Pilih batch
            </button>
            <button
              type="button"
              className={`field-choice${form.batchMode === 'new' ? ' is-active' : ''}`}
              onClick={() => update('batchMode', 'new')}
            >
              Batch baru
            </button>
          </div>
        </Field>

        {form.batchMode === 'existing' ? (
          <Field label="Batch" required wide>
            <select
              className="field-input"
              value={form.batchId}
              onChange={(event) => chooseBatch(event.target.value)}
            >
              <option value="">Pilih batch…</option>
              {options.batch.map((row) => (
                <option key={row.id} value={row.refId}>
                  {row.name} · {text(row.data.purchaseType) === 'import' ? 'Impor' : 'Lokal'}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Nomor batch" required>
              <input
                className="field-input"
                value={form.batchNumber}
                onChange={(event) => update('batchNumber', event.target.value)}
                placeholder="Contoh: GZ-2026-01"
              />
            </Field>
            <Field label="Tipe pembelian" required>
              <select
                className="field-input"
                value={form.purchaseType}
                onChange={(event) =>
                  update('purchaseType', event.target.value as 'import' | 'local')
                }
              >
                <option value="local">Lokal</option>
                <option value="import">Impor</option>
              </select>
            </Field>
            <Field label="Negara" hint="Kode ISO 3 huruf, pisahkan koma. Wajib untuk impor." wide>
              <input
                className="field-input"
                value={form.countries}
                onChange={(event) => update('countries', event.target.value)}
                placeholder="CN, VN, TH"
              />
            </Field>
            <Field label="Tanggal keberangkatan">
              <input
                className="field-input"
                type="date"
                value={form.departureDate}
                onChange={(event) => update('departureDate', event.target.value)}
              />
            </Field>
            <Field label="Target CBM">
              <input
                className="field-input"
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={form.targetCbm}
                onChange={(event) => update('targetCbm', event.target.value)}
              />
            </Field>
          </>
        )}
      </Section>

      <Section title="Supplier" hint="Supplier baru otomatis tersimpan saat sinkronisasi.">
        <Field label="Pilih atau buat supplier" wide as="div">
          <div className="field-choice-row">
            <button
              type="button"
              className={`field-choice${form.supplierMode === 'existing' ? ' is-active' : ''}`}
              onClick={() => update('supplierMode', 'existing')}
            >
              Pilih supplier
            </button>
            <button
              type="button"
              className={`field-choice${form.supplierMode === 'new' ? ' is-active' : ''}`}
              onClick={() => update('supplierMode', 'new')}
            >
              Supplier baru
            </button>
          </div>
        </Field>

        {form.supplierMode === 'existing' ? (
          <Field label="Supplier" required wide>
            <select
              className="field-input"
              value={form.supplierId}
              onChange={(event) => chooseSupplier(event.target.value)}
            >
              <option value="">Pilih supplier…</option>
              {options.supplier.map((row) => (
                <option key={row.id} value={row.refId}>
                  {row.name}
                  {row.code ? ` (${row.code})` : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Nama supplier / toko" required wide>
              <input
                className="field-input"
                value={form.supplierName}
                onChange={(event) => update('supplierName', event.target.value)}
                placeholder="Contoh: Guangzhou Lighting Co."
              />
            </Field>
            <Field label="Kota">
              <input
                className="field-input"
                value={form.supplierCity}
                onChange={(event) => update('supplierCity', event.target.value)}
              />
            </Field>
            <Field label="Telepon">
              <input
                className="field-input"
                value={form.supplierPhone}
                onChange={(event) => update('supplierPhone', event.target.value)}
                inputMode="tel"
              />
            </Field>
            <Field label="Alamat" wide>
              <input
                className="field-input"
                value={form.supplierAddress}
                onChange={(event) => update('supplierAddress', event.target.value)}
              />
            </Field>
          </>
        )}
      </Section>

      <Section
        title="Invoice / Nota"
        hint="Nomor invoice wajib ada agar pembelian bisa diselesaikan."
      >
        <Field label="Nomor invoice supplier" required wide>
          <input
            className="field-input"
            value={form.supplierInvoiceNumber}
            onChange={(event) => update('supplierInvoiceNumber', event.target.value)}
            placeholder="Contoh: INV-2026-001"
          />
        </Field>
      </Section>

      <details className="field-form__section field-later">
        <summary className="field-later__summary">
          <span>
            <strong>Opsional</strong>
            <small>Tanggal invoice, mata uang, jatuh tempo, catatan</small>
          </span>
          <span className="field-later__state">{form.currency}</span>
        </summary>
        <div className="field-later__body">
          <Section title="Detail lainnya">
            <Field label="Tanggal invoice">
              <input
                className="field-input"
                type="date"
                value={form.invoiceDate}
                onChange={(event) => update('invoiceDate', event.target.value)}
              />
            </Field>
            <Field label="Mata uang">
              <select
                className="field-input"
                value={form.currency}
                onChange={(event) => update('currency', event.target.value)}
              >
                {currencyOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Kurs" hint="Wajib diisi jika mata uang bukan IDR.">
              <input
                className="field-input"
                type="number"
                min="0"
                step="0.0001"
                inputMode="decimal"
                value={form.exchangeRate}
                onChange={(event) => update('exchangeRate', event.target.value)}
                placeholder="Contoh: 2180"
              />
            </Field>
            <Field label="Jatuh tempo">
              <input
                className="field-input"
                type="date"
                value={form.dueDate}
                onChange={(event) => update('dueDate', event.target.value)}
              />
            </Field>
            <Field label="Catatan" wide>
              <textarea
                className="field-input field-textarea"
                rows={3}
                value={form.notes}
                onChange={(event) => update('notes', event.target.value)}
                placeholder="Catatan tambahan (opsional)"
              />
            </Field>
          </Section>
        </div>
      </details>

      <Section
        title="Tujuan barang"
        hint={
          options.warehouse.length === 0 || options.division.length === 0
            ? 'Data gudang/divisi belum tersedia. Tujuan bisa dipilih nanti saat online.'
            : 'Biasanya sudah terisi otomatis. Bisa diubah.'
        }
      >
        <Field label="Gudang tujuan" required={options.warehouse.length > 0}>
          <select
            className="field-input"
            value={form.warehouseId}
            onChange={(event) => update('warehouseId', event.target.value)}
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
            value={form.divisionId}
            onChange={(event) => update('divisionId', event.target.value)}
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
            Jika data gudang/divisi belum tersedia, tujuan boleh dikosongkan dan dilengkapi saat
            online sebelum pembelian dikirim.
          </InlineNotice>
        )}
      </Section>

      <div className="field-sticky-actions">
        <button type="button" className="field-button" onClick={onCancel} disabled={saving}>
          Batal
        </button>
        <button
          type="button"
          className="field-button field-button--primary"
          onClick={submit}
          disabled={saving}
        >
          {saving ? 'Menyimpan…' : 'Simpan & lanjut ke barang'}
        </button>
      </div>
    </div>
  )
}
