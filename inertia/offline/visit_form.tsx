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
  batchDisplayDetails,
  switchBatchMode,
  visitBatchFields,
} from '@shared/purchase_batch_selection'
import { pickDefaultDivision, pickDefaultWarehouse } from '@shared/purchase_destination'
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
import { AlertModal, Field, InlineNotice, ScreenHeader, Section } from './ui'
import { SearchSelect } from './search_select'
import { fetchExchangeRate } from './api'
import { ONLINE_MODE } from './runtime'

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

type RateStatus = {
  status: 'idle' | 'loading' | 'auto' | 'manual' | 'offline' | 'error'
  currency?: string
  rate?: number
  source?: string
  message?: string
}

function formatRateValue(rate: number) {
  return String(Math.round(rate * 10000) / 10000)
}

function formatRateDisplay(rate: number) {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 4 }).format(rate)
}

function initialForm(visit: LocalVisit, options: MasterOptions): FormState {
  const supplierMode =
    visit.supplierId || (!visit.supplierName && options.supplier.length > 0) ? 'existing' : 'new'
  const batchMode: BatchMode = visit.purchaseBatchId
    ? 'existing'
    : visit.batchNumber
      ? 'new'
      : 'none'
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
    currency: visit.purchaseType === 'import' ? visit.currency || 'IDR' : 'IDR',
    exchangeRate:
      visit.purchaseType === 'import'
        ? numberText(visit.exchangeRate) || ((visit.currency || 'IDR') === 'IDR' ? '1' : '')
        : '1',
    warehouseId: visit.warehouseId ?? defaultWarehouse?.refId ?? '',
    divisionId: visit.divisionId ?? defaultDivision?.refId ?? '',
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
  const [draftLoaded, setDraftLoaded] = useState(ONLINE_MODE)
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const [draftMessage, setDraftMessage] = useState<string | null>(null)
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([])
  const [rateStatus, setRateStatus] = useState<RateStatus>({ status: 'idle' })
  const rateRequestRef = useRef(0)
  const duplicateConfirmedRef = useRef(false)
  const formRef = useRef(form)
  const draftTimerRef = useRef<number | null>(null)
  const draftVisitIdRef = useRef<string | null>(isNew ? null : visit.id)
  const submittedRef = useRef(false)
  const draftId = isNew ? newVisitDraftId(visit.ownerId) : editVisitDraftId(visit.id)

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
  const supplierOptions = useMemo(
    () =>
      options.supplier.map((row) => ({
        value: row.refId,
        label: `${row.name}${row.code ? ` (${row.code})` : ''}`,
        description: text(row.data.city) || undefined,
        keywords: `${row.name} ${row.code ?? ''} ${text(row.data.city)}`,
      })),
    [options.supplier]
  )
  const batchOptions = useMemo(
    () =>
      options.batch.map((row) => {
        const details = batchDisplayDetails(row.data)
        return {
          value: row.refId,
          label: `${row.name} · ${details.purchaseType}`,
          description: details.departureDate ? `Keberangkatan ${details.departureDate}` : undefined,
          keywords: `${row.name} ${row.code ?? ''} ${details.purchaseType}`,
        }
      }),
    [options.batch]
  )
  const selectedBatch = useMemo(
    () => options.batch.find((row) => row.refId === form.batchId),
    [options.batch, form.batchId]
  )
  const selectedBatchDetails = useMemo(
    () => (selectedBatch ? batchDisplayDetails(selectedBatch.data) : null),
    [selectedBatch]
  )
  const duplicateNewBatch = useMemo(() => {
    const number = form.batchNumber.trim().toLocaleLowerCase('id')
    if (form.batchMode !== 'new' || !number) return null
    return options.batch.find((row) => row.name.trim().toLocaleLowerCase('id') === number) ?? null
  }, [form.batchMode, form.batchNumber, options.batch])
  const countryOptionsFiltered = useMemo(() => {
    const selected = new Set(parseCountries(form.countries))
    return countrySelectOptions
      .filter((option) => !selected.has(option.value))
      .map((option) => ({
        value: option.value,
        label: option.name,
        keywords: option.value,
      }))
  }, [form.countries])

  useEffect(() => {
    if (ONLINE_MODE) return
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
      if (ONLINE_MODE) return Date.now()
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

  function chooseBatchMode(mode: BatchMode) {
    setTouched(true)
    setFormError(null)
    setFieldErrors((current) => {
      const next = { ...current }
      delete next.batchId
      delete next.batchNumber
      return next
    })
    setForm((current) => {
      const nextSelection = switchBatchMode(
        {
          mode: current.batchMode,
          batchId: current.batchId,
          batchNumber: current.batchNumber,
        },
        mode
      )
      return {
        ...current,
        batchMode: nextSelection.mode,
        batchId: nextSelection.batchId,
        batchNumber: nextSelection.batchNumber,
      }
    })
  }

  function chooseBatch(batchId: string) {
    const batch = options.batch.find((row) => row.refId === batchId)
    if (!batch) return
    const details = batchDisplayDetails(batch.data)
    const purchaseType = details.purchaseType === 'Impor' ? 'import' : 'local'
    const exchangeRate =
      typeof batch.data.exchangeRate === 'number' && Number.isFinite(batch.data.exchangeRate)
        ? String(batch.data.exchangeRate)
        : ''

    setTouched(true)
    setFormError(null)
    setFieldErrors((current) => {
      const next = { ...current }
      delete next.batchId
      delete next.batchNumber
      delete next.countries
      delete next.exchangeRate
      return next
    })
    setForm((current) => ({
      ...current,
      batchMode: 'existing',
      batchId,
      purchaseType,
      countries: purchaseType === 'import' ? details.countries : '',
      departureDate: details.departureDate || current.departureDate,
      currency: purchaseType === 'local' ? 'IDR' : current.currency,
      exchangeRate: purchaseType === 'local' ? '1' : exchangeRate || current.exchangeRate,
    }))
  }

  function choosePurchaseType(type: 'import' | 'local') {
    if (form.batchMode === 'existing') return
    setTouched(true)
    setFormError(null)
    setFieldErrors((current) => {
      const next = { ...current }
      delete next.currency
      delete next.exchangeRate
      if (type === 'local') delete next.countries
      return next
    })
    setForm((current) => ({
      ...current,
      purchaseType: type,
      ...(type === 'local' ? { currency: 'IDR', exchangeRate: '1' } : {}),
    }))
    if (type === 'local') {
      rateRequestRef.current += 1
      setRateStatus({ status: 'idle' })
    }
  }

  async function loadAutoRate(currencyInput: string) {
    const code = currencyInput.trim().toUpperCase()
    const requestId = ++rateRequestRef.current
    if (code === 'IDR') {
      setRateStatus({ status: 'idle' })
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setRateStatus({ status: 'offline', currency: code })
      return
    }
    setRateStatus({ status: 'loading', currency: code })
    try {
      const result = await fetchExchangeRate(code, 'IDR')
      if (requestId !== rateRequestRef.current) return
      setForm((current) =>
        current.purchaseType === 'import' && current.currency.toUpperCase() === code
          ? { ...current, exchangeRate: formatRateValue(result.rate) }
          : current
      )
      setRateStatus({
        status: 'auto',
        currency: code,
        rate: result.rate,
        source: result.source,
      })
    } catch (error) {
      if (requestId !== rateRequestRef.current) return
      setRateStatus({
        status: 'error',
        currency: code,
        message:
          error instanceof Error && error.message
            ? `${error.message} Isi kurs manual.`
            : 'Kurs otomatis gagal diambil. Isi kurs manual.',
      })
    }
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
    setForm((current) => ({
      ...current,
      currency,
      exchangeRate: currency === 'IDR' ? '1' : '',
    }))
    if (currency === 'IDR') {
      rateRequestRef.current += 1
      setRateStatus({ status: 'idle' })
    } else {
      void loadAutoRate(currency)
    }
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
    const batchFields = visitBatchFields({
      mode: current.batchMode,
      batchId: current.batchId,
      batchNumber: current.batchNumber,
    })
    const candidate = {
      supplierId: current.supplierMode === 'existing' ? current.supplierId || null : null,
      supplierName:
        current.supplierMode === 'existing'
          ? (candidateSupplier?.name ?? trimOrNull(current.supplierName))
          : trimOrNull(current.supplierName),
      supplierInvoiceNumber: trimOrNull(current.supplierInvoiceNumber),
      invoiceDate: trimOrNull(current.invoiceDate),
      purchaseBatchId: batchFields.purchaseBatchId,
      batchNumber: batchFields.batchNumber,
      items: [],
    }
    return findDuplicateVisits(candidate, withItems, {
      excludeId: isNew ? null : visit.id,
      limit: 3,
    })
  }

  async function submit() {
    const issues = validateVisitForm(form, {
      hasWarehouseOptions: options.warehouse.length > 0,
      hasDivisionOptions: options.division.length > 0,
    })
    if (issues.length > 0) {
      applyFieldErrors(issues)
      setFormError([...new Set(issues.map((issue) => issue.message))].join('\n'))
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
      const supplierName =
        form.supplierMode === 'existing'
          ? (selectedSupplier?.name ?? trimOrNull(form.supplierName))
          : trimOrNull(form.supplierName)
      const actor = await currentActor()
      const now = Date.now()
      const visitId = isNew ? (draftVisitIdRef.current ?? visit.id) : visit.id
      const batchFields = visitBatchFields({
        mode: form.batchMode,
        batchId: form.batchId,
        batchNumber: form.batchNumber,
      })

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
        purchaseBatchId: batchFields.purchaseBatchId,
        batchNumber: batchFields.batchNumber,
        purchaseType: form.purchaseType,
        countries: parseCountries(form.countries),
        departureDate: trimOrNull(form.departureDate),
        targetCbm: numberOrNull(form.targetCbm),
        supplierInvoiceNumber: trimOrNull(form.supplierInvoiceNumber),
        invoiceDate: trimOrNull(form.invoiceDate),
        dueDate: trimOrNull(form.dueDate),
        currency: form.purchaseType === 'import' ? form.currency || 'IDR' : 'IDR',
        exchangeRate: form.purchaseType === 'import' ? numberOrNull(form.exchangeRate) : 1,
        warehouseId: form.warehouseId || null,
        warehouseName: selectedWarehouse?.name ?? null,
        divisionId: form.divisionId || null,
        divisionName: selectedDivision?.name ?? null,
        notes: trimOrNull(form.notes),
        version: isNew ? 1 : visit.version + 1,
        dirty: true,
        syncState: 'pending',
        ...(visit.submitStatus === 'conflict' || visit.submitStatus === 'failed'
          ? { submitStatus: null, submitMessage: null, submitBlockers: null }
          : {}),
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
        subtitle="Isi data utama; detail lain bisa dilengkapi di website."
        onBack={() => void handleCancel()}
        hideTitle
      />

      <div className="field-step-banner">Langkah 1 dari 3 · Isi data pembelian</div>

      {!ONLINE_MODE && (draftStatus !== 'idle' || draftLoaded) && (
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

      {!ONLINE_MODE && draftMessage && <InlineNotice tone="info">{draftMessage}</InlineNotice>}

      {duplicateMatches.length > 0 && (
        <AlertModal
          className="field-duplicate-panel field-duplicate-modal"
          title="Pembelian mirip sudah ada"
          tone="warning"
          message="Periksa dulu sebelum menyimpan. Pembelian yang mirip tidak memblokir Anda."
          primaryLabel="Tetap simpan"
          primaryClassName="field-duplicate-confirm"
          onPrimary={() => {
            duplicateConfirmedRef.current = true
            setDuplicateMatches([])
            void submit()
          }}
          secondaryLabel="Batal"
          secondaryClassName="field-duplicate-cancel"
          onSecondary={() => setDuplicateMatches([])}
          onClose={() => setDuplicateMatches([])}
        >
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
        </AlertModal>
      )}

      {formError && (
        <AlertModal
          title="Perlu dilengkapi"
          tone="warning"
          message={formError}
          onClose={() => setFormError(null)}
        />
      )}

      <Section title="Data pembelian">
        <Field label="Judul pembelian" required wide error={fieldErrors.name}>
          <input
            className="field-input"
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
            placeholder="Contoh: Beli lampu di Toko A"
          />
        </Field>
        <Field
          label="Tipe pembelian"
          required
          hint={form.batchMode === 'existing' ? 'Mengikuti tipe batch yang dipilih.' : undefined}
        >
          <SearchSelect
            value={form.purchaseType}
            onChange={(value) => choosePurchaseType(value as 'import' | 'local')}
            options={[
              { value: 'local', label: 'Lokal' },
              { value: 'import', label: 'Impor' },
            ]}
            ariaLabel="Tipe pembelian"
            disabled={form.batchMode === 'existing'}
          />
        </Field>
      </Section>
      <Section
        title="Batch pengiriman"
        hint="Opsional. Pilih jika pembelian ini masuk ke pengiriman tertentu."
      >
        <Field label="Pilihan batch" wide as="div">
          <div className="field-choice-row">
            <button
              type="button"
              className={`field-choice${form.batchMode === 'none' ? ' is-active' : ''}`}
              onClick={() => chooseBatchMode('none')}
            >
              Tanpa batch
            </button>
            <button
              type="button"
              className={`field-choice${form.batchMode === 'existing' ? ' is-active' : ''}`}
              onClick={() => chooseBatchMode('existing')}
            >
              Pilih batch
            </button>
            <button
              type="button"
              className={`field-choice${form.batchMode === 'new' ? ' is-active' : ''}`}
              onClick={() => chooseBatchMode('new')}
            >
              Buat batch baru
            </button>
          </div>
        </Field>
        {form.batchMode === 'existing' && (
          <Field label="Batch pengiriman" required wide error={fieldErrors.batchId}>
            <SearchSelect
              value={form.batchId}
              options={batchOptions}
              onChange={chooseBatch}
              placeholder="Cari atau pilih batch…"
              searchPlaceholder="Cari nomor batch…"
              ariaLabel="Batch pengiriman"
              emptyText="Batch tidak ditemukan di data tersinkron"
            />
          </Field>
        )}
        {form.batchMode === 'new' && (
          <Field
            label="Nomor batch baru"
            required
            wide
            error={fieldErrors.batchNumber}
            hint="Batch baru dibuat saat pembelian diselesaikan dan berhasil disinkronkan."
          >
            <input
              className="field-input"
              value={form.batchNumber}
              onChange={(event) => update('batchNumber', event.target.value)}
              placeholder="Contoh: IMP-CHN-2026-12"
            />
            {duplicateNewBatch && (
              <InlineNotice tone="warning">
                Nomor batch ini sudah ada di data tersinkron. Sebaiknya pilih batch existing agar
                pembelian terhubung ke batch yang benar.{' '}
                <button
                  type="button"
                  className="field-link-button"
                  onClick={() => chooseBatch(duplicateNewBatch.refId)}
                >
                  Pilih batch ini
                </button>
              </InlineNotice>
            )}
          </Field>
        )}
        {form.batchMode === 'existing' && selectedBatch && (
          <InlineNotice tone="info">
            <div>
              Pembelian akan memakai batch <strong>{selectedBatch.name}</strong> yang sudah ada.
            </div>
            <div>
              Tipe: {selectedBatchDetails?.purchaseType ?? '-'}
              {selectedBatchDetails?.countries
                ? ` · Negara: ${selectedBatchDetails.countries}`
                : ''}
              {selectedBatchDetails?.departureDate
                ? ` · Keberangkatan: ${selectedBatchDetails.departureDate}`
                : ''}
            </div>
          </InlineNotice>
        )}
      </Section>
      {form.purchaseType === 'import' && (
        <Section title="Negara yang dikunjungi">
          <Field
            label="Negara yang dikunjungi"
            hint="Ketik nama/kode negara untuk melihat rekomendasi, lalu pilih. Wajib untuk impor; bisa lebih dari satu negara yang dikunjungi."
            error={fieldErrors.countries}
            wide
            as="div"
          >
            <div className="field-country-picker">
              <SearchSelect
                value=""
                options={countryOptionsFiltered}
                onChange={addCountry}
                placeholder="Cari negara (nama atau kode)…"
                searchPlaceholder="Cari negara (nama atau kode)…"
                ariaLabel="Cari negara"
                emptyText="Tidak ada negara yang cocok"
              />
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
        </Section>
      )}

      <Section
        title="Supplier / toko"
        hint="Cari lalu pilih supplier yang terdaftar, atau tambah supplier/toko baru dari pencarian."
      >
        <Field label="Pilih atau tambah supplier/toko" wide as="div">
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
            <SearchSelect
              value={form.supplierId}
              options={supplierOptions}
              onChange={chooseSupplier}
              placeholder="Cari atau pilih supplier / toko…"
              searchPlaceholder="Cari nama, kode, atau kota supplier…"
              ariaLabel="Cari supplier"
              emptyText="Supplier tidak ditemukan — ketik untuk menambah supplier baru"
              createLabel={(query) => `+ Tambah supplier/toko baru “${query}”`}
              onCreate={(query) => {
                update('supplierMode', 'new')
                update('supplierId', '')
                update('supplierName', query.trim())
              }}
            />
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

      {form.purchaseType === 'import' ? (
        <Section title="Mata uang & kurs" hint="Khusus pembelian impor. Untuk IDR gunakan kurs 1.">
          <Field label="Mata uang" required error={fieldErrors.currency}>
            <SearchSelect
              value={form.currency}
              options={currencyOptions.map((option) => ({
                value: option.value,
                label: option.value,
              }))}
              onChange={chooseCurrency}
              ariaLabel="Mata uang"
              searchPlaceholder="Cari mata uang…"
            />
          </Field>
          <Field
            label="Kurs"
            required
            hint={
              form.currency === 'IDR'
                ? 'Untuk IDR kurs = 1.'
                : rateStatus.currency && rateStatus.currency !== form.currency
                  ? 'Isi kurs manual atau ambil ulang setelah memilih mata uang.'
                  : rateStatus.status === 'loading'
                    ? `Mengambil kurs ${form.currency} → IDR otomatis…`
                    : rateStatus.status === 'auto' && rateStatus.rate
                      ? `Kurs otomatis 1 ${form.currency} = ${formatRateDisplay(rateStatus.rate)} IDR (${rateStatus.source ?? 'online'}). Bisa diedit manual.`
                      : rateStatus.status === 'offline'
                        ? 'Sedang offline. Isi kurs manual; kurs otomatis tersedia saat online.'
                        : rateStatus.status === 'error'
                          ? (rateStatus.message ?? 'Kurs otomatis gagal diambil. Isi kurs manual.')
                          : rateStatus.status === 'manual'
                            ? 'Kurs diedit manual.'
                            : 'Terisi otomatis saat online setelah memilih mata uang; bisa diedit manual.'
            }
            error={fieldErrors.exchangeRate}
          >
            <input
              className="field-input"
              type="number"
              min="0"
              step="0.0001"
              inputMode="decimal"
              value={form.exchangeRate}
              onChange={(event) => {
                update('exchangeRate', event.target.value)
                setRateStatus({ status: 'manual', currency: form.currency })
              }}
              placeholder="Contoh: 1 untuk IDR, 2180 untuk USD"
            />
            {form.currency !== 'IDR' && (
              <button
                type="button"
                className="field-link-button"
                onClick={() => void loadAutoRate(form.currency)}
                disabled={rateStatus.status === 'loading' && rateStatus.currency === form.currency}
                style={{ justifySelf: 'start' }}
              >
                {rateStatus.status === 'loading' && rateStatus.currency === form.currency
                  ? 'Mengambil kurs…'
                  : 'Ambil kurs otomatis'}
              </button>
            )}
          </Field>
        </Section>
      ) : (
        <InlineNotice tone="info">
          Pembelian lokal otomatis memakai Rupiah (IDR) dengan kurs 1.
        </InlineNotice>
      )}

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
