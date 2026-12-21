import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { countryName, countryOptions } from '@shared/countries'
import { currencyOptions } from '@shared/currencies'
import { findDuplicateVisits, type DuplicateMatch } from '@shared/purchase_duplicate'
import {
  parseCountryCodes,
  validateVisitForm,
  type ValidationIssue,
} from '@shared/purchase_validation'
import {
  currentActor,
  deleteFormDraft,
  editVisitDraftId,
  getFormDraft,
  listItems,
  listLocalVisits,
  newVisitDraftId,
  recordAudit,
  saveFormDraft,
  saveVisit,
  type LocalVisit,
  type MasterOptions,
} from './store'
import { Field, InlineNotice, ScreenHeader, Section } from './ui'

type BatchMode = 'existing' | 'new' | 'none'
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

const DRAFT_STRING_FIELDS: (keyof FormState)[] = [
  'name',
  'batchId',
  'batchNumber',
  'countries',
  'departureDate',
  'targetCbm',
  'supplierId',
  'supplierName',
  'supplierCity',
  'supplierPhone',
  'supplierAddress',
  'supplierInvoiceNumber',
  'invoiceDate',
  'dueDate',
  'currency',
  'exchangeRate',
  'warehouseId',
  'divisionId',
  'notes',
]

function parseDraftValues(raw: unknown): FormState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (
    record.batchMode !== 'existing' &&
    record.batchMode !== 'new' &&
    record.batchMode !== 'none'
  ) {
    return null
  }
  if (record.supplierMode !== 'existing' && record.supplierMode !== 'new') return null
  if (record.purchaseType !== 'import' && record.purchaseType !== 'local') return null
  for (const key of DRAFT_STRING_FIELDS) {
    if (typeof record[key] !== 'string') return null
  }
  return {
    name: record.name as string,
    batchMode: record.batchMode,
    batchId: record.batchId as string,
    batchNumber: record.batchNumber as string,
    purchaseType: record.purchaseType,
    countries: record.countries as string,
    departureDate: record.departureDate as string,
    targetCbm: record.targetCbm as string,
    supplierMode: record.supplierMode,
    supplierId: record.supplierId as string,
    supplierName: record.supplierName as string,
    supplierCity: record.supplierCity as string,
    supplierPhone: record.supplierPhone as string,
    supplierAddress: record.supplierAddress as string,
    supplierInvoiceNumber: record.supplierInvoiceNumber as string,
    invoiceDate: record.invoiceDate as string,
    dueDate: record.dueDate as string,
    currency: record.currency as string,
    exchangeRate: record.exchangeRate as string,
    warehouseId: record.warehouseId as string,
    divisionId: record.divisionId as string,
    notes: record.notes as string,
  }
}

function savedTimeLabel(timestamp: number | null) {
  if (!timestamp) return ''
  try {
    return new Intl.DateTimeFormat('id-ID', { timeStyle: 'short' }).format(new Date(timestamp))
  } catch {
    return ''
  }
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
  return parseCountryCodes(value)
}

const countrySelectOptions = countryOptions
  .map((option) => ({ value: option.value, name: countryName(option.value) }))
  .sort((left, right) => left.name.localeCompare(right.name, 'id'))

function initialForm(visit: LocalVisit, options: MasterOptions): FormState {
  const batchMode = visit.purchaseBatchId ? 'existing' : visit.batchNumber ? 'new' : 'none'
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
    exchangeRate:
      numberText(visit.exchangeRate) || ((visit.currency || 'IDR') === 'IDR' ? '1' : ''),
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
  onOpenVisit,
  setError,
}: {
  visit: LocalVisit
  options: MasterOptions
  isNew: boolean
  onSaved: (visit: LocalVisit) => void
  onCancel: () => void
  onOpenVisit?: (visitId: string) => void
  setError: (message: string | null) => void
}) {
  const [form, setForm] = useState<FormState>(() => initialForm(visit, options))
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [touched, setTouched] = useState(false)
  const [draftLoaded, setDraftLoaded] = useState(false)
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const [draftMessage, setDraftMessage] = useState<string | null>(null)
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([])
  const [supplierSearch, setSupplierSearch] = useState('')
  const duplicateConfirmedRef = useRef(false)
  const formRef = useRef(form)
  const draftTimerRef = useRef<number | null>(null)
  const draftVisitIdRef = useRef<string | null>(isNew ? null : visit.id)
  const submittedRef = useRef(false)
  const draftId = isNew ? newVisitDraftId(visit.ownerId) : editVisitDraftId(visit.id)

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
  const filteredSuppliers = useMemo(() => {
    const query = supplierSearch.trim().toLocaleLowerCase('id')
    if (!query) return options.supplier
    return options.supplier.filter(
      (row) =>
        row.refId === form.supplierId ||
        [row.name, row.code, text(row.data.city)]
          .filter(Boolean)
          .some((value) => String(value).toLocaleLowerCase('id').includes(query))
    )
  }, [form.supplierId, options.supplier, supplierSearch])

  useEffect(() => {
    let active = true
    getFormDraft(draftId)
      .then((draft) => {
        if (!active) return
        if (!draft) {
          setDraftLoaded(true)
          return
        }
        const values = parseDraftValues(draft.values)
        if (!values) {
          void deleteFormDraft(draftId).catch(() => undefined)
          setDraftMessage('Draft lokal rusak dan diabaikan. Form dimulai dari data awal.')
          setDraftLoaded(true)
          return
        }
        formRef.current = values
        setForm(values)
        if (isNew && draft.visitId) draftVisitIdRef.current = draft.visitId
        setDraftSavedAt(draft.updatedAt)
        setDraftStatus('saved')
        setDraftMessage(
          isNew
            ? 'Draft pembelian baru dipulihkan dari penyimpanan lokal.'
            : 'Perubahan yang belum disimpan dipulihkan dari draft lokal.'
        )
        setDraftLoaded(true)
      })
      .catch(() => {
        if (active) {
          setDraftMessage('Draft lokal tidak dapat dibaca.')
          setDraftLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [draftId, isNew])

  function cancelDraftTimer() {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current)
      draftTimerRef.current = null
    }
  }

  const writeDraft = useCallback(
    async (current: FormState) => {
      const visitId = isNew ? (draftVisitIdRef.current ?? crypto.randomUUID()) : visit.id
      if (isNew) draftVisitIdRef.current = visitId
      const now = Date.now()
      await saveFormDraft({
        id: draftId,
        ownerId: visit.ownerId,
        visitId,
        kind: isNew ? 'new' : 'edit',
        values: { ...current },
        updatedAt: now,
      })
      return now
    },
    [draftId, isNew, visit.id, visit.ownerId]
  )

  useEffect(() => {
    formRef.current = form
    if (!draftLoaded || !touched || saving || submittedRef.current) return
    setDraftStatus('saving')
    cancelDraftTimer()
    const snapshot = form
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null
      writeDraft(snapshot)
        .then((savedAt) => {
          setDraftSavedAt(savedAt)
          setDraftStatus('saved')
          setDraftMessage(null)
        })
        .catch((caught) => {
          setDraftStatus('error')
          setDraftMessage(
            caught instanceof Error
              ? `Gagal menyimpan draft: ${caught.message}`
              : 'Gagal menyimpan draft. Penyimpanan perangkat mungkin penuh.'
          )
        })
    }, 500)
    return cancelDraftTimer
  }, [form, touched, draftLoaded, saving, draftId, isNew, visit.id, visit.ownerId, writeDraft])

  useEffect(() => {
    const flush = () => {
      if (!touched || saving || submittedRef.current || draftTimerRef.current === null) return
      cancelDraftTimer()
      writeDraft(formRef.current)
        .then((savedAt) => {
          setDraftSavedAt(savedAt)
          setDraftStatus('saved')
        })
        .catch(() => setDraftStatus('error'))
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [touched, saving, draftId, isNew, visit.id, visit.ownerId, writeDraft])

  async function handleCancel() {
    if (touched && !saving && !submittedRef.current) {
      cancelDraftTimer()
      await writeDraft(formRef.current).catch(() => undefined)
    }
    onCancel()
  }

  async function discardDraft(resetValues: FormState) {
    cancelDraftTimer()
    try {
      await deleteFormDraft(draftId)
    } catch {
      // Draft yang gagal dihapus tetap tidak menghentikan reset form.
    }
    if (isNew) draftVisitIdRef.current = null
    duplicateConfirmedRef.current = false
    setDuplicateMatches([])
    formRef.current = resetValues
    setForm(resetValues)
    setFieldErrors({})
    setFormError(null)
    setTouched(false)
    setDraftStatus('idle')
    setDraftSavedAt(null)
    setDraftMessage('Draft dihapus. Form dikembalikan ke data awal.')
    if (!isNew) {
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: visit.id,
        type: 'draft_discarded',
        summary: 'Draft perubahan pada form pembelian dibuang.',
      })
    }
  }

  function applyFieldErrors(issues: ValidationIssue[]) {
    const next: Record<string, string> = {}
    for (const issue of issues) {
      if (!next[issue.field]) next[issue.field] = issue.message
    }
    setFieldErrors(next)
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setTouched(true)
    setFormError(null)
    setFieldErrors((current) => {
      if (!current[key]) return current
      const next = { ...current }
      delete next[key]
      return next
    })
    setForm((current) => ({ ...current, [key]: value }))
  }

  function chooseCurrency(currency: string) {
    setTouched(true)
    setFormError(null)
    setFieldErrors((current) => {
      const next = { ...current }
      delete next.currency
      delete next.exchangeRate
      return next
    })
    setForm((current) => {
      const parsed = numberOrNull(current.exchangeRate)
      const exchangeRate =
        currency === 'IDR'
          ? parsed && parsed > 0
            ? current.exchangeRate
            : '1'
          : current.currency === 'IDR' && current.exchangeRate.trim() === '1'
            ? ''
            : current.exchangeRate
      return { ...current, currency, exchangeRate }
    })
  }

  function addCountry(code: string) {
    if (!code) return
    const selected = parseCountries(form.countries)
    if (selected.includes(code)) return
    update('countries', [...selected, code].join(', '))
  }

  function removeCountry(code: string) {
    update(
      'countries',
      parseCountries(form.countries)
        .filter((item) => item !== code)
        .join(', ')
    )
  }

  function chooseBatch(batchId: string) {
    setTouched(true)
    setFormError(null)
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
      exchangeRate:
        numberText(batch?.data.exchangeRate) ||
        current.exchangeRate ||
        (current.currency === 'IDR' ? '1' : ''),
    }))
  }

  function chooseSupplier(supplierId: string) {
    setTouched(true)
    setFormError(null)
    const supplier = options.supplier.find((row) => row.refId === supplierId)
    setForm((current) => ({
      ...current,
      supplierId,
      supplierName: supplier?.name ?? current.supplierName,
      supplierCity: text(supplier?.data.city) || current.supplierCity,
      supplierPhone: current.supplierPhone,
    }))
  }

  async function findHeaderDuplicates(current: FormState) {
    const allLocalVisits = await listLocalVisits()
    const existing = allLocalVisits.filter((row) => row.ownerId === visit.ownerId)
    const others = existing.filter((row) => (isNew ? true : row.id !== visit.id))
    const withItems = await Promise.all(
      others.map(async (row) => ({
        ...row,
        items: await listItems(row.id),
      }))
    )
    const candidateSupplier = options.supplier.find((row) => row.refId === current.supplierId)
    const candidateBatch = options.batch.find((row) => row.refId === current.batchId)
    const candidate = {
      supplierId: current.supplierMode === 'existing' ? current.supplierId || null : null,
      supplierName:
        current.supplierMode === 'existing'
          ? (candidateSupplier?.name ?? trimOrNull(current.supplierName))
          : trimOrNull(current.supplierName),
      supplierInvoiceNumber: trimOrNull(current.supplierInvoiceNumber),
      invoiceDate: trimOrNull(current.invoiceDate),
      purchaseBatchId: current.batchMode === 'existing' ? current.batchId || null : null,
      batchNumber:
        current.batchMode === 'none'
          ? null
          : current.batchMode === 'existing'
            ? (candidateBatch?.name ?? trimOrNull(current.batchNumber))
            : trimOrNull(current.batchNumber),
      items: [],
    }
    return findDuplicateVisits(candidate, withItems, {
      excludeId: isNew ? null : visit.id,
      limit: 3,
    })
  }

  async function submit() {
    const issues = validateVisitForm(
      {
        ...form,
      },
      {
        hasWarehouseOptions: options.warehouse.length > 0,
        hasDivisionOptions: options.division.length > 0,
      }
    )
    if (issues.length > 0) {
      applyFieldErrors(issues)
      setFormError(issues[0].message)
      return
    }
    setFieldErrors({})
    setFormError(null)

    if (!duplicateConfirmedRef.current) {
      try {
        const duplicates = await findHeaderDuplicates(form)
        if (duplicates.length > 0) {
          setDuplicateMatches(duplicates)
          return
        }
      } catch {
        // Pemeriksaan duplikat bersifat peringatan; kegagalan membaca data lokal tidak memblokir simpan.
      }
    }

    setSaving(true)
    setError(null)

    try {
      const batchNumber =
        form.batchMode === 'none'
          ? null
          : form.batchMode === 'existing'
            ? (selectedBatch?.name ?? trimOrNull(form.batchNumber))
            : trimOrNull(form.batchNumber)
      const supplierName =
        form.supplierMode === 'existing'
          ? (selectedSupplier?.name ?? trimOrNull(form.supplierName))
          : trimOrNull(form.supplierName)
      const actor = await currentActor()
      const now = Date.now()
      const visitId = isNew ? (draftVisitIdRef.current ?? visit.id) : visit.id

      const next: LocalVisit = {
        ...visit,
        id: visitId,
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
        createdAt: visit.createdAt ?? now,
        createdBy: visit.createdBy ?? actor.name ?? actor.userId ?? null,
        updatedBy: actor.name ?? actor.userId ?? null,
        updatedAt: now,
      }

      await saveVisit(next)
      await deleteFormDraft(draftId).catch(() => undefined)
      cancelDraftTimer()
      submittedRef.current = true
      await recordAudit({
        ownerId: visit.ownerId,
        visitId: next.id,
        entityId: next.id,
        type: isNew ? 'visit_created' : 'visit_updated',
        summary: isNew
          ? `Pembelian "${next.name}" dibuat.`
          : `Pembelian "${next.name}" diperbarui.`,
      })
      duplicateConfirmedRef.current = false
      setDuplicateMatches([])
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
        onBack={() => void handleCancel()}
      />

      <div className="field-step-banner">Langkah 1 dari 3 · Isi data pembelian</div>

      {(draftStatus !== 'idle' || draftLoaded) && (
        <div className="field-draft-bar" role="status" aria-live="polite">
          <span className="field-draft-bar__status" data-draft-status={draftStatus}>
            {draftStatus === 'saving'
              ? 'Menyimpan draft…'
              : draftStatus === 'error'
                ? 'Gagal menyimpan draft di perangkat.'
                : draftStatus === 'saved'
                  ? `Tersimpan lokal${draftSavedAt ? ` · ${savedTimeLabel(draftSavedAt)}` : ''}`
                  : 'Draft otomatis tersimpan di perangkat saat Anda mengetik.'}
          </span>
          {(touched || draftStatus === 'saved' || draftStatus === 'error') && (
            <button
              type="button"
              className="field-link-button"
              onClick={() => void discardDraft(initialForm(visit, options))}
              disabled={saving}
            >
              Buang draft
            </button>
          )}
        </div>
      )}

      {draftMessage && <InlineNotice tone="info">{draftMessage}</InlineNotice>}

      {duplicateMatches.length > 0 && (
        <section className="field-form__section field-duplicate-panel" aria-label="Pembelian mirip">
          <h3>Pembelian mirip sudah ada</h3>
          <p className="field-muted-copy">
            Periksa dulu sebelum menyimpan. Pembelian yang mirip tidak memblokir Anda.
          </p>
          <ul className="field-duplicate-list">
            {duplicateMatches.map((match) => (
              <li key={match.visit.id}>
                <div>
                  <strong>{match.visit.name || 'Pembelian tanpa judul'}</strong>
                  <span>{match.reasons.join(' ')}</span>
                </div>
                {onOpenVisit && (
                  <button
                    type="button"
                    className="field-link-button"
                    onClick={() => onOpenVisit(match.visit.id)}
                  >
                    Buka
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="field-duplicate-actions">
            <button
              type="button"
              className="field-button field-duplicate-cancel"
              onClick={() => setDuplicateMatches([])}
            >
              Batal
            </button>
            <button
              type="button"
              className="field-button field-button--primary"
              onClick={() => {
                duplicateConfirmedRef.current = true
                setDuplicateMatches([])
                void submit()
              }}
            >
              Tetap simpan
            </button>
          </div>
        </section>
      )}

      {formError && <InlineNotice tone="error">{formError}</InlineNotice>}

      <Section title="Data pembelian" hint="Judul singkat yang mudah dikenali di daftar.">
        <Field label="Judul pembelian" required wide error={fieldErrors.name}>
          <input
            className="field-input"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Contoh: Beli lampu di Toko A"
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
              className={`field-choice${form.batchMode === 'none' ? ' is-active' : ''}`}
              onClick={() => update('batchMode', 'none')}
            >
              Tanpa batch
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
          <Field label="Batch" required wide error={fieldErrors.batchId}>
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
        ) : form.batchMode === 'new' ? (
          <>
            <Field label="Nomor batch" required error={fieldErrors.batchNumber}>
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
            <Field
              label="Negara asal"
              hint="Pilih negara asal barang. Wajib untuk impor; bisa lebih dari satu."
              error={fieldErrors.countries}
              wide
              as="div"
            >
              <div className="field-country-picker">
                <select
                  className="field-input"
                  aria-label="Tambah negara"
                  value=""
                  onChange={(event) => {
                    addCountry(event.target.value)
                    event.target.value = ''
                  }}
                >
                  <option value="">Pilih negara…</option>
                  {countrySelectOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.name}
                    </option>
                  ))}
                </select>
                {parseCountries(form.countries).length > 0 ? (
                  <div className="field-country-chips" role="list" aria-label="Negara dipilih">
                    {parseCountries(form.countries).map((code) => (
                      <button
                        key={code}
                        type="button"
                        className="field-chip is-active field-country-chip"
                        onClick={() => removeCountry(code)}
                        aria-label={`Hapus negara ${countryName(code)}`}
                      >
                        {countryName(code)} <span aria-hidden="true">×</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="field-form__hint">Belum ada negara dipilih.</span>
                )}
              </div>
            </Field>
            <Field label="Tanggal keberangkatan" error={fieldErrors.departureDate}>
              <input
                className="field-input"
                type="date"
                value={form.departureDate}
                onChange={(event) => update('departureDate', event.target.value)}
              />
            </Field>
            <Field label="Target CBM" error={fieldErrors.targetCbm}>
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
        ) : (
          <Field label="Tipe pembelian" required>
            <select
              className="field-input"
              value={form.purchaseType}
              onChange={(event) => update('purchaseType', event.target.value as 'import' | 'local')}
            >
              <option value="local">Lokal</option>
              <option value="import">Impor</option>
            </select>
          </Field>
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
          <Field label="Supplier" required wide error={fieldErrors.supplierId}>
            <input
              className="field-input"
              value={supplierSearch}
              onChange={(event) => setSupplierSearch(event.target.value)}
              placeholder="Cari nama, kode, atau kota supplier…"
              aria-label="Cari supplier"
            />
            <select
              className="field-input"
              value={form.supplierId}
              onChange={(event) => chooseSupplier(event.target.value)}
            >
              <option value="">Pilih supplier…</option>
              {filteredSuppliers.map((row) => (
                <option key={row.id} value={row.refId}>
                  {row.name}
                  {row.code ? ` (${row.code})` : ''}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <>
            <Field label="Nama supplier / toko" required wide error={fieldErrors.supplierName}>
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

      <Section
        title="Mata uang & kurs"
        hint="Wajib diisi untuk semua pembelian. Gunakan kurs 1 bila memakai IDR."
      >
        <Field label="Mata uang" required error={fieldErrors.currency}>
          <select
            className="field-input"
            value={form.currency}
            onChange={(event) => chooseCurrency(event.target.value)}
          >
            {currencyOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.value}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Kurs"
          required
          hint="Wajib diisi. Untuk IDR biasanya 1."
          error={fieldErrors.exchangeRate}
        >
          <input
            className="field-input"
            type="number"
            min="0"
            step="0.0001"
            inputMode="decimal"
            value={form.exchangeRate}
            onChange={(event) => update('exchangeRate', event.target.value)}
            placeholder="Contoh: 1 untuk IDR, 2180 untuk USD"
          />
        </Field>
      </Section>

      <details className="field-form__section field-later">
        <summary className="field-later__summary">
          <span>
            <strong>Opsional</strong>
            <small>Tanggal invoice, jatuh tempo, catatan</small>
          </span>
          <span className="field-later__state">{form.currency}</span>
        </summary>
        <div className="field-later__body">
          <Section title="Detail lainnya">
            <Field label="Tanggal invoice" error={fieldErrors.invoiceDate}>
              <input
                className="field-input"
                type="date"
                value={form.invoiceDate}
                onChange={(event) => update('invoiceDate', event.target.value)}
              />
            </Field>
            <Field label="Jatuh tempo" error={fieldErrors.dueDate}>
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
        <Field
          label="Gudang tujuan"
          required={options.warehouse.length > 0}
          error={fieldErrors.warehouseId}
        >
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
        <Field
          label="Divisi tujuan"
          required={options.division.length > 0}
          error={fieldErrors.divisionId}
        >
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
        <button
          type="button"
          className="field-button"
          onClick={() => void handleCancel()}
          disabled={saving}
        >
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
