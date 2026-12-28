import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Alert,
  App,
  Button,
  DatePicker,
  Divider,
  Drawer,
  Form,
  Image,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Table,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs from 'dayjs'
import type { Dayjs } from 'dayjs'
import { ArrowRight, Pencil, Plus, Ruler, Smartphone, Trash2 } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import FormSection from '~/components/form_section'
import { CurrencySelect } from '~/components/currency_select'
import StatusTag from '~/components/status_tag'
import WorkflowSteps from '~/components/workflow_steps'
import { ConfirmAction, useConfirmAction } from '~/components/confirm_action'
import {
  apiGet,
  apiSend,
  apiUpload,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatQuantity,
} from '~/lib/api'
import { useDebouncedValue, useMediaQuery } from '~/lib/hooks'
import { focusFirstError } from '~/lib/forms'
import { localDraftSummaries, type VisitDraftSummary } from '~/offline/store'
import { pickDefaultDivision, pickDefaultWarehouse } from '@shared/purchase_destination'

type Option = {
  id: string
  name: string
  code?: string | null
  batchNumber?: string | null
  purchaseType?: 'import' | 'local' | null
  variants?: { id: string; name: string; code?: string | null }[]
  variant?: { id: string; name: string; code?: string | null } | null
}

type SupplierPurchaseRow = {
  id: string
  internalNumber: string
  status: string
  currency: string
  totalAmount: string
  totalPaid: string
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  dueDate?: string | null
  additionalNote?: string | null
  createdAt: string
  supplier?: { name: string } | null
  batch?: { batchNumber: string } | null
}

type DraftItem = {
  id: string
  qty: number
  pricePerUnit: string
  product?: { name: string; code: string | null } | null
  variant?: { name: string; code?: string | null } | null
  variantName?: string | null
  variantCode?: string | null
  purchaseRequestItem?: {
    id: string
    approvedQty?: string | null
    fulfilledQty?: string | null
    purchaseRequest?: { requestNumber?: string | null } | null
  } | null
}

type DetailMeasurement = {
  lengthMm: string | number | null
  widthMm: string | number | null
  heightMm: string | number | null
  diameterMm: string | number | null
  cbmPerUnit: string | number | null
  method?: string | null
}

type DetailRow = {
  id: string
  qty: number
  code: string | null
  totalPrice: string | null
  cbmPerUnit?: string | number | null
  totalCbm?: string | number | null
  measurementStatus?: 'pending' | 'completed' | 'not_required' | null
  measurement?: DetailMeasurement | null
  measurements?: DetailMeasurement[]
  product?: { name: string } | null
  variant?: { name: string; code?: string | null } | null
  variantName?: string | null
  variantCode?: string | null
}

type FulfillableRequestItem = {
  id: string
  productId: string
  variantId: string | null
  approvedQty: string
  fulfilledQty?: string | null
  product?: { name: string; code: string | null } | null
  variant?: { name: string; code?: string | null } | null
  purchaseRequest?: { requestNumber?: string | null } | null
}

type SupplierPurchaseDetail = SupplierPurchaseRow & {
  draftItems?: DraftItem[]
  details?: DetailRow[]
  fieldPhotos?: {
    purchaseDetailId: string
    captureItemId: string
    photoId: string
    side: string
  }[]
}

const fieldPhotoSideLabel: Record<string, string> = {
  top: 'Atas',
  bottom: 'Bawah',
  left: 'Kiri',
  right: 'Kanan',
  front: 'Depan',
  back: 'Belakang',
  documentation: 'Dokumentasi',
}

type CreateFormValues = {
  purchaseBatchId?: string
  purchaseType: 'import' | 'local'
  supplierId: string
  supplierInvoiceNumber: string
  invoiceDate?: Dayjs
  currency: string
  exchangeRate: number
  dueDate?: Dayjs
  notes?: string
}

type InfoFormValues = {
  supplierInvoiceNumber?: string
  invoiceDate?: Dayjs
  dueDate?: Dayjs
  notes?: string
}

type SupplierFormValues = {
  name: string
  code?: string
  city?: string
}

type ProductFormValues = {
  name: string
  code?: string
  variantName?: string
  variantCode?: string
}

type VariantFormValues = {
  name: string
  code?: string
}

const statusOptions = [
  { value: 'draft', label: 'Belum selesai' },
  { value: 'finalized', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
]

function variantLabel(
  variant?: { name: string; code?: string | null } | null,
  variantName?: string | null,
  variantCode?: string | null
) {
  const name = variant?.name ?? variantName
  if (!name) return null
  const code = variant?.code ?? variantCode
  return code ? `${name} (${code})` : name
}

function measurementSummary(measurement?: DetailMeasurement | null) {
  if (!measurement) return null
  const parts: string[] = []
  const formatMm = (value: string | number | null) => {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed > 0 ? `${Math.round(parsed * 10) / 10}` : null
  }
  const length = formatMm(measurement.lengthMm)
  const width = formatMm(measurement.widthMm)
  const height = formatMm(measurement.heightMm)
  const diameter = formatMm(measurement.diameterMm)
  if (length && width && height) parts.push(`${length} × ${width} × ${height} mm`)
  else if (diameter && height) parts.push(`⌀ ${diameter} × ${height} mm`)
  else if (diameter) parts.push(`⌀ ${diameter} mm`)
  else if (length || width || height) {
    parts.push([length, width, height].filter(Boolean).join(' × ') + ' mm')
  }
  const cbm = Number(measurement.cbmPerUnit ?? 0)
  if (cbm > 0) parts.push(`CBM ${cbm.toFixed(6)}`)
  return parts.join(' · ') || null
}

export default function SupplierPurchasesPage() {
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const page = usePage()
  const mobile = useMediaQuery('(max-width: 1023px)')
  const initialMode =
    new URLSearchParams(page.url.split('?')[1] ?? '').get('mode') === 'lapangan'
      ? 'lapangan'
      : 'online'
  const [mode, setMode] = useState<'online' | 'lapangan'>(initialMode)
  const [createOpen, setCreateOpen] = useState(false)
  const [supplierOpen, setSupplierOpen] = useState(false)
  const [productOpen, setProductOpen] = useState(false)
  const [variantOpen, setVariantOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [supplierSelectOpen, setSupplierSelectOpen] = useState(false)
  const [productSelectOpen, setProductSelectOpen] = useState(false)
  const productImageInputRef = useRef<HTMLInputElement>(null)
  const initialPurchase = new URLSearchParams(page.url.split('?')[1] ?? '').get('purchase')
  const [selectedId, setSelectedId] = useState<string | null>(initialPurchase)
  const [search, setSearch] = useState('')
  const [supplierSearch, setSupplierSearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string | undefined>()
  const debouncedSearch = useDebouncedValue(search)
  const debouncedSupplierSearch = useDebouncedValue(supplierSearch)
  const debouncedProductSearch = useDebouncedValue(productSearch)
  const [form] = Form.useForm<CreateFormValues>()
  const purchaseType = Form.useWatch('purchaseType', form)
  const [rateHint, setRateHint] = useState(
    'Terisi otomatis saat online setelah memilih mata uang; bisa diedit manual.'
  )
  const [supplierForm] = Form.useForm<SupplierFormValues>()
  const [productForm] = Form.useForm<ProductFormValues>()
  const [variantForm] = Form.useForm<VariantFormValues>()
  const [infoForm] = Form.useForm<InfoFormValues>()
  const [itemForm] = Form.useForm()
  const selectedProductId = Form.useWatch('productId', itemForm) as string | undefined
  const selectedVariantId = Form.useWatch('variantId', itemForm) as string | undefined

  const purchases = useQuery({
    queryKey: ['supplier-purchases'],
    queryFn: () => apiGet<SupplierPurchaseRow[]>('/api/supplier-purchases'),
  })
  const fieldDrafts = useQuery({
    queryKey: ['field-drafts'],
    queryFn: () => localDraftSummaries(),
    retry: false,
    refetchOnWindowFocus: true,
  })
  const batches = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<Option[]>('/api/purchase-batches'),
  })
  const suppliers = useQuery({
    queryKey: ['master', 'suppliers', debouncedSupplierSearch],
    queryFn: () =>
      apiGet<Option[]>(
        `/api/master/suppliers${debouncedSupplierSearch ? `?search=${encodeURIComponent(debouncedSupplierSearch)}` : ''}`
      ),
  })
  const products = useQuery({
    queryKey: ['master', 'products', debouncedProductSearch],
    queryFn: () =>
      apiGet<Option[]>(
        `/api/master/products${debouncedProductSearch ? `?search=${encodeURIComponent(debouncedProductSearch)}` : ''}`
      ),
  })
  const selectedProduct = useMemo(
    () => (products.data ?? []).find((row) => row.id === selectedProductId),
    [products.data, selectedProductId]
  )
  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: () => apiGet<Option[]>('/api/master/warehouses'),
  })
  const divisions = useQuery({
    queryKey: ['master', 'divisions'],
    queryFn: () => apiGet<Option[]>('/api/master/divisions'),
  })
  const defaultWarehouse = useMemo(
    () => pickDefaultWarehouse(warehouses.data ?? []),
    [warehouses.data]
  )
  const defaultDivision = useMemo(() => pickDefaultDivision(divisions.data ?? []), [divisions.data])

  const detail = useQuery({
    queryKey: ['supplier-purchase', selectedId],
    queryFn: () => apiGet<SupplierPurchaseDetail>(`/api/supplier-purchases/${selectedId}`),
    enabled: Boolean(selectedId),
  })
  const fulfillableRequestItems = useQuery({
    queryKey: ['purchase-request-items', 'fulfillable'],
    queryFn: () => apiGet<FulfillableRequestItem[]>('/api/purchase-requests/items/fulfillable'),
    enabled: Boolean(selectedId),
  })
  const matchingRequestItems = useMemo(() => {
    if (!selectedProductId) return []
    return (fulfillableRequestItems.data ?? []).filter((row) => {
      if (row.productId !== selectedProductId) return false
      if ((row.variantId ?? null) !== (selectedVariantId ?? null)) return false
      return Number(row.approvedQty) - Number(row.fulfilledQty ?? 0) > 0
    })
  }, [fulfillableRequestItems.data, selectedProductId, selectedVariantId])

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['supplier-purchases'] })
    await queryClient.invalidateQueries({ queryKey: ['purchase-request-items', 'fulfillable'] })
    if (selectedId) {
      await queryClient.invalidateQueries({ queryKey: ['supplier-purchase', selectedId] })
    }
  }

  const create = useMutation({
    mutationFn: (values: CreateFormValues) =>
      apiSend('POST', '/api/supplier-purchases', {
        ...values,
        invoiceDate: values.invoiceDate?.format('YYYY-MM-DD'),
        dueDate: values.dueDate?.format('YYYY-MM-DD'),
      }),
    onSuccess: async () => {
      message.success('Pembelian draft dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const updateInfo = useMutation({
    mutationFn: (values: InfoFormValues) =>
      apiSend('PUT', `/api/supplier-purchases/${selectedId}/info`, {
        supplierInvoiceNumber: values.supplierInvoiceNumber ?? '',
        invoiceDate: values.invoiceDate?.format('YYYY-MM-DD') ?? '',
        dueDate: values.dueDate?.format('YYYY-MM-DD') ?? '',
        notes: values.notes ?? '',
      }),
    onSuccess: async () => {
      message.success('Invoice & catatan diperbarui')
      setInfoOpen(false)
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  useEffect(() => {
    if (!infoOpen || !detail.data) return
    infoForm.setFieldsValue({
      supplierInvoiceNumber: detail.data.supplierInvoiceNumber ?? '',
      invoiceDate: detail.data.invoiceDate ? dayjs(detail.data.invoiceDate) : undefined,
      dueDate: detail.data.dueDate ? dayjs(detail.data.dueDate) : undefined,
      notes: detail.data.additionalNote ?? '',
    })
  }, [infoOpen, detail.data, infoForm])

  const createSupplier = useMutation({
    mutationFn: (values: SupplierFormValues) =>
      apiSend<Option>('POST', '/api/master/suppliers', values),
    onSuccess: async (supplier) => {
      queryClient.setQueryData<Option[]>(
        ['master', 'suppliers', debouncedSupplierSearch],
        (rows) => {
          const next = [...(rows ?? []).filter((row) => row.id !== supplier.id), supplier]
          return next.sort((a, b) => a.name.localeCompare(b.name, 'id'))
        }
      )
      await queryClient.invalidateQueries({ queryKey: ['master', 'suppliers'] })
      form.setFieldValue('supplierId', supplier.id)
      setSupplierOpen(false)
      supplierForm.resetFields()
      message.success('Toko baru ditambahkan dan dipilih')
    },
    onError: (error: Error) => message.error(error.message),
  })

  const createProduct = useMutation({
    mutationFn: (values: ProductFormValues) =>
      apiSend<Option>('POST', '/api/master/products', values),
    onSuccess: async (product) => {
      queryClient.setQueryData<Option[]>(['master', 'products', debouncedProductSearch], (rows) => {
        const next = [...(rows ?? []).filter((row) => row.id !== product.id), product]
        return next.sort((a, b) => a.name.localeCompare(b.name, 'id'))
      })
      await queryClient.invalidateQueries({ queryKey: ['master', 'products'] })
      itemForm.setFieldsValue({
        productId: product.id,
        variantId: product.variant?.id,
        purchaseRequestItemId: undefined,
      })
      setProductOpen(false)
      productForm.resetFields()
      setProductSearch(product.name)
      message.success('Produk/SKU baru ditambahkan dan dipilih')
    },
    onError: (error: Error) => message.error(error.message),
  })

  const createVariant = useMutation({
    mutationFn: (values: VariantFormValues) =>
      apiSend<Option>('POST', `/api/master/products/${selectedProductId}/variants`, values),
    onSuccess: async (variant) => {
      itemForm.setFieldsValue({ variantId: variant.id, purchaseRequestItemId: undefined })
      setVariantOpen(false)
      variantForm.resetFields()
      await queryClient.invalidateQueries({ queryKey: ['master', 'products'] })
      message.success('Varian ditambahkan dan dipilih')
    },
    onError: (error: Error) => message.error(error.message),
  })

  async function autoFillSupplierRate(currency: string) {
    const code = currency.trim().toUpperCase()
    if (code === 'IDR') {
      setRateHint('Untuk IDR kurs = 1.')
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setRateHint('Sedang offline. Isi kurs manual; kurs otomatis tersedia saat online.')
      return
    }
    setRateHint(`Mengambil kurs ${code} → IDR otomatis…`)
    try {
      const response = await fetch(`/api/exchange-rate?from=${encodeURIComponent(code)}&to=IDR`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      })
      const payload = (await response.json().catch(() => ({}))) as {
        rate?: unknown
        source?: unknown
        error?: unknown
      }
      if (!response.ok) {
        throw new Error(
          payload.error ? String(payload.error) : 'Kurs otomatis gagal diambil. Isi kurs manual.'
        )
      }
      const rate = Number(payload.rate)
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error('Kurs otomatis tidak valid. Isi kurs manual.')
      }
      form.setFieldValue('exchangeRate', Math.round(rate * 10000) / 10000)
      setRateHint(
        `Kurs otomatis 1 ${code} = ${new Intl.NumberFormat('id-ID', {
          maximumFractionDigits: 4,
        }).format(
          rate
        )} IDR (${payload.source ? String(payload.source) : 'online'}). Bisa diedit manual.`
      )
    } catch (error) {
      setRateHint(
        error instanceof Error && error.message
          ? `${error.message} Isi kurs manual.`
          : 'Kurs otomatis gagal diambil. Isi kurs manual.'
      )
    }
  }

  async function searchProductByImage(file: File) {
    try {
      const result = await apiUpload<{
        matches: { productId: string; name: string; code: string | null; score: number }[]
      }>(
        '/api/master/products/image-search',
        (() => {
          const data = new FormData()
          data.append('file', file)
          return data
        })()
      )
      const match = result.matches[0]
      if (!match) {
        message.info('Tidak ada produk yang mirip dengan foto tersebut.')
        return
      }
      itemForm.setFieldsValue({
        productId: match.productId,
        variantId: undefined,
        purchaseRequestItemId: undefined,
      })
      setProductSearch(match.name)
      setProductSelectOpen(false)
      message.success(`Produk ditemukan: ${match.name}`)
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Pencarian gambar gagal')
    } finally {
      if (productImageInputRef.current) productImageInputRef.current.value = ''
    }
  }

  const addItem = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      apiSend('POST', `/api/supplier-purchases/${selectedId}/items`, {
        ...values,
        targetWarehouseId: values.targetWarehouseId ?? defaultWarehouse?.id,
        targetDivisionId: values.targetDivisionId ?? defaultDivision?.id,
      }),
    onSuccess: async () => {
      message.success('Barang ditambahkan')
      itemForm.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const removeItem = useMutation({
    mutationFn: (itemId: string) =>
      apiSend('DELETE', `/api/supplier-purchases/${selectedId}/items/${itemId}`),
    onSuccess: async () => {
      message.success('Barang dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ path }: { path: string }) =>
      apiSend('POST', `/api/supplier-purchases/${selectedId}/${path}`, {}),
    onSuccess: async (_data, variables) => {
      message.success(
        variables.path === 'finalize' ? 'Pembelian diselesaikan' : 'Pembelian dibatalkan'
      )
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (purchases.data ?? []).filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false
      if (!needle) return true
      return [
        row.internalNumber,
        row.supplier?.name,
        row.batch?.batchNumber,
        row.supplierInvoiceNumber,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [purchases.data, debouncedSearch, statusFilter])

  const columns: ColumnsType<SupplierPurchaseRow> = [
    {
      title: 'Nomor',
      dataIndex: 'internalNumber',
      key: 'internalNumber',
      render: (value: string, row) => (
        <div className="product-cell__text">
          <span style={{ fontWeight: 500 }}>{value}</span>
          {row.supplierInvoiceNumber && (
            <span className="product-cell__meta">Invoice {row.supplierInvoiceNumber}</span>
          )}
        </div>
      ),
    },
    {
      title: 'Batch',
      key: 'batch',
      width: 170,
      render: (_, row) => row.batch?.batchNumber ?? <span className="muted">Langsung</span>,
    },
    {
      title: 'Supplier',
      key: 'supplier',
      render: (_, row) => row.supplier?.name ?? '-',
    },
    {
      title: 'Tgl invoice',
      dataIndex: 'invoiceDate',
      key: 'invoiceDate',
      width: 130,
      render: (value: string | null) =>
        value ? (
          <span className="tabular">{formatDate(value)}</span>
        ) : (
          <span className="muted">-</span>
        ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: 'Total',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      align: 'right',
      width: 170,
      render: (value: string, row) => (
        <span className="tabular">{formatCurrency(value, row.currency)}</span>
      ),
    },
    {
      title: 'Dibuat',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 160,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 100,
      align: 'right',
      render: (_, row) => (
        <Button size="small" onClick={() => setSelectedId(row.id)}>
          Kelola
        </Button>
      ),
    },
  ]

  const current = detail.data

  const draftItems = current?.draftItems ?? []
  const details = current?.details ?? []

  const itemColumns: ColumnsType<DraftItem> = [
    {
      title: 'Produk',
      key: 'product',
      render: (_, row) => {
        const variant = variantLabel(row.variant, row.variantName, row.variantCode)
        const requestNumber = row.purchaseRequestItem?.purchaseRequest?.requestNumber
        return (
          <div className="product-cell__text">
            <span className="product-cell__name">{row.product?.name ?? '-'}</span>
            {variant && <span className="product-cell__meta">Varian: {variant}</span>}
            {requestNumber && (
              <span className="product-cell__meta">Permintaan pembelian: {requestNumber}</span>
            )}
          </div>
        )
      },
    },
    {
      title: 'Jumlah',
      dataIndex: 'qty',
      key: 'qty',
      align: 'right',
      width: 80,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Harga satuan',
      dataIndex: 'pricePerUnit',
      key: 'pricePerUnit',
      align: 'right',
      width: 150,
      render: (value: string) => (
        <span className="tabular">{formatCurrency(value, current?.currency ?? 'IDR')}</span>
      ),
    },
    {
      title: 'Aksi',
      key: 'remove',
      width: 64,
      align: 'right',
      render: (_, row) => (
        <Button
          size="small"
          type="text"
          danger
          icon={<Trash2 size={16} />}
          aria-label={`Hapus ${row.product?.name ?? 'item'}`}
          onClick={() =>
            confirm({
              title: `Hapus ${row.product?.name ?? 'item ini'}?`,
              description: 'Item akan dihapus dari draft pembelian ini.',
              okText: 'Hapus item',
              danger: true,
              onConfirm: () => removeItem.mutate(row.id),
            })
          }
        />
      ),
    },
  ]

  const detailColumns: ColumnsType<DetailRow> = [
    {
      title: 'Produk',
      key: 'product',
      render: (_, row) => {
        const variant = variantLabel(row.variant, row.variantName, row.variantCode)
        return (
          <div className="product-cell__text">
            <span className="product-cell__name">{row.product?.name ?? '-'}</span>
            {variant && <span className="product-cell__meta">Varian: {variant}</span>}
          </div>
        )
      },
    },
    {
      title: 'Jumlah',
      dataIndex: 'qty',
      key: 'qty',
      align: 'right',
      width: 80,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Pengukuran gudang',
      key: 'measurement',
      width: 190,
      render: (_, row) => {
        const measurement = row.measurement ?? row.measurements?.[0] ?? null
        if (row.measurementStatus === 'completed' && measurement) {
          return (
            <div className="product-cell__text">
              <span className="product-cell__name">Selesai</span>
              <span className="product-cell__meta">
                {measurementSummary(measurement) ?? 'Tersimpan'}
              </span>
            </div>
          )
        }
        return (
          <span className="muted">
            {row.measurementStatus === 'not_required'
              ? 'Tidak perlu'
              : 'Belum diukur — wajib sebelum inbound'}
          </span>
        )
      },
    },
    {
      title: 'Kode detail',
      dataIndex: 'code',
      key: 'code',
      width: 150,
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Total',
      dataIndex: 'totalPrice',
      key: 'totalPrice',
      align: 'right',
      width: 150,
      render: (value: string | null) => (
        <span className="tabular">{formatCurrency(value ?? 0, current?.currency ?? 'IDR')}</span>
      ),
    },
  ]

  const openField = (path: string) => {
    window.location.assign(`/purchasing/offline#${path}`)
  }
  const currentUserId = page.props.user?.id
  const localDrafts = (fieldDrafts.data ?? []).filter(
    (draft) => !currentUserId || draft.ownerId === currentUserId
  )
  const draftCount = localDrafts.length

  const fieldPanel = (
    <section className="panel-card field-purchase-panel">
      <div className="field-purchase-panel__head">
        <div>
          <span className="field-purchase-eyebrow">
            <Smartphone size={15} /> Tanpa internet
          </span>
          <h2>Pembelian di lokasi</h2>
          <p>
            Buat pembelian, supplier, barang, dan foto langsung di perangkat. Data tetap aman saat
            aplikasi ditutup dan dikirim otomatis saat online.
          </p>
        </div>
      </div>

      {fieldDrafts.isLoading ? (
        <div className="field-purchase-empty">Memuat pembelian offline…</div>
      ) : fieldDrafts.error ? (
        <div className="field-purchase-empty field-purchase-empty--error">
          <span>Data offline tidak dapat dibaca di browser ini.</span>
          <Button size="small" onClick={() => fieldDrafts.refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : draftCount === 0 ? (
        <div className="field-purchase-empty">
          <Smartphone size={28} />
          <strong>Belum ada pembelian offline</strong>
          <span>Mulai pembelian pertama lewat tombol di atas; tidak perlu internet.</span>
        </div>
      ) : (
        <div className="field-draft-list">
          {localDrafts.map((draft: VisitDraftSummary) => (
            <button
              type="button"
              key={draft.id}
              className="field-draft-row"
              onClick={() => openField(`/visit/${draft.id}`)}
            >
              <span className="field-draft-row__main">
                <strong>{draft.name || 'Pembelian tanpa nama'}</strong>
                <span>{draft.supplierName ?? 'Supplier baru'}</span>
                <span>
                  {draft.itemCount} barang · {draft.photoCount} foto ·{' '}
                  {formatDateTime(new Date(draft.updatedAt).toISOString())}
                </span>
              </span>
              <span className="field-draft-row__side">
                <span
                  className={`field-draft-state${
                    draft.submitStatus === 'finalized' || draft.syncState === 'synced'
                      ? ' is-ready'
                      : draft.submitStatus === 'pending_review'
                        ? ' is-warning'
                        : draft.submitStatus === 'conflict' ||
                            draft.submitStatus === 'failed' ||
                            draft.syncState === 'conflict' ||
                            draft.syncState === 'failed'
                          ? ' is-danger'
                          : ''
                  }`}
                >
                  {draft.submitStatus === 'finalized'
                    ? 'Selesai'
                    : draft.submitStatus === 'pending_review'
                      ? 'Menunggu persetujuan'
                      : draft.submitStatus === 'conflict' || draft.submitStatus === 'failed'
                        ? 'Perlu diperbaiki'
                        : draft.syncState === 'synced'
                          ? 'Terkirim'
                          : draft.syncState === 'conflict'
                            ? 'Perlu dicek'
                            : draft.syncState === 'failed'
                              ? 'Gagal'
                              : draft.syncState === 'syncing'
                                ? 'Mengirim'
                                : draft.status === 'ready'
                                  ? 'Siap dikirim'
                                  : 'Belum selesai'}
                </span>
                <ArrowRight size={16} />
              </span>
            </button>
          ))}
        </div>
      )}

      <p className="field-purchase-note">
        Pembelian offline tersimpan di perangkat ini dan dikirim otomatis saat online. Setelah
        terkirim, data masuk ke tab Online dan mengikuti alur penyelesaian yang sama.
      </p>
    </section>
  )

  return (
    <Page
      title="Pembelian"
      description="Kelola pembelian online, atau lanjutkan pembelian offline yang tersimpan di perangkat ini."
      actions={
        mode === 'lapangan' ? (
          <Button type="primary" icon={<Plus size={16} />} onClick={() => openField('/new')}>
            Buat pembelian offline
          </Button>
        ) : (
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
            Buat pembelian
          </Button>
        )
      }
    >
      <Segmented
        block
        className="purchase-mode-switch"
        value={mode}
        onChange={(value) => setMode(value as 'online' | 'lapangan')}
        options={[
          { label: 'Online', value: 'online' },
          { label: `Offline${draftCount > 0 ? ` (${draftCount})` : ''}`, value: 'lapangan' },
        ]}
      />

      {mode === 'online' ? (
        <>
          <FilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Cari nomor, supplier, atau invoice"
            activeCount={(search ? 1 : 0) + (statusFilter ? 1 : 0)}
            onReset={() => setStatusFilter(undefined)}
            filters={
              <Select
                allowClear
                placeholder="Semua status"
                value={statusFilter}
                onChange={setStatusFilter}
                options={statusOptions}
                style={{ width: 170 }}
                aria-label="Filter status pembelian"
              />
            }
          />

          <DataTable
            rows={filtered}
            columns={columns}
            rowKey="id"
            loading={purchases.isLoading}
            error={purchases.error as Error | null}
            onRetry={() => purchases.refetch()}
            isFiltered={Boolean(search.trim() || statusFilter)}
            emptyTitle="Belum ada pembelian supplier"
            emptyDescription="Mulai draft pembelian, tambahkan item, lalu finalisasi setelah data lengkap."
            emptyAction={
              <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
                Buat pembelian pertama
              </Button>
            }
            mobileCard={(row) => (
              <>
                <div className="data-card__head">
                  <div className="data-card__identity">
                    <span className="data-card__eyebrow">Pembelian supplier</span>
                    <span className="data-card__title">{row.internalNumber}</span>
                    <span className="data-card__subtitle">{row.supplier?.name ?? 'Supplier'}</span>
                  </div>
                  <StatusTag status={row.status} />
                </div>
                <div className="data-card__body">
                  <div className="data-card__row">
                    <span className="label">Batch / keberangkatan</span>
                    <span className="value">{row.batch?.batchNumber ?? 'Langsung'}</span>
                  </div>
                  <div className="data-card__row">
                    <span className="label">Total</span>
                    <span className="value">{formatCurrency(row.totalAmount, row.currency)}</span>
                  </div>
                  <div className="data-card__row">
                    <span className="label">Tgl invoice</span>
                    <span className="value">
                      {row.invoiceDate ? formatDate(row.invoiceDate) : '-'}
                    </span>
                  </div>
                  <div className="data-card__row">
                    <span className="label">Dibuat</span>
                    <span className="value">{formatDateTime(row.createdAt)}</span>
                  </div>
                </div>
                <div className="data-card__actions">
                  <Button onClick={() => setSelectedId(row.id)}>Kelola</Button>
                </div>
              </>
            )}
          />
        </>
      ) : (
        fieldPanel
      )}

      <Modal
        title="Buat pembelian"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        okText="Simpan pembelian"
        cancelText="Batal"
        confirmLoading={create.isPending}
        destroyOnHidden
        width={640}
        className="app-modal"
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ currency: 'IDR', purchaseType: 'local', exchangeRate: 1 }}
          onFinish={(values) => create.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection
            title="Data pembelian"
            description="Isi data wajib dulu; detail lain bisa dibuka di bagian bawah."
          >
            <Form.Item
              name="supplierId"
              label="Supplier / toko"
              extra="Toko baru bisa ditambahkan langsung dari daftar ini."
              rules={[{ required: true, message: 'Pilih supplier atau toko.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Cari supplier atau toko terdaftar"
                open={supplierSelectOpen}
                onOpenChange={setSupplierSelectOpen}
                onSearch={setSupplierSearch}
                filterOption={false}
                options={(suppliers.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
                popupRender={(menu) => (
                  <>
                    {menu}
                    <Divider style={{ margin: '8px 0' }} />
                    <Button
                      type="text"
                      icon={<Plus size={16} />}
                      style={{ width: '100%', textAlign: 'left' }}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setSupplierSelectOpen(false)
                        setSupplierOpen(true)
                      }}
                    >
                      Tambah toko baru
                    </Button>
                  </>
                )}
              />
            </Form.Item>
            <Form.Item
              name="purchaseType"
              label="Tipe pembelian"
              extra="Menentukan mata uang dan alur pembelian."
              rules={[{ required: true, message: 'Pilih tipe pembelian.' }]}
            >
              <Select
                onChange={(value) => {
                  if (value === 'local') {
                    form.setFieldsValue({ currency: 'IDR', exchangeRate: 1 })
                    setRateHint('Pembelian lokal otomatis IDR dengan kurs 1.')
                  } else {
                    setRateHint(
                      'Terisi otomatis saat online setelah memilih mata uang; bisa diedit manual.'
                    )
                  }
                }}
                options={[
                  { value: 'local', label: 'Lokal' },
                  { value: 'import', label: 'Impor' },
                ]}
              />
            </Form.Item>
            {purchaseType === 'import' ? (
              <>
                <Form.Item
                  name="currency"
                  label="Mata uang"
                  rules={[{ required: true, message: 'Pilih mata uang.' }]}
                >
                  <CurrencySelect
                    onChange={(value) => {
                      if (typeof value === 'string') void autoFillSupplierRate(value)
                    }}
                  />
                </Form.Item>
                <Form.Item
                  name="exchangeRate"
                  label="Kurs"
                  extra={rateHint}
                  rules={[{ required: true, message: 'Isi kurs pembelian.' }]}
                >
                  <InputNumber
                    min={0.0001}
                    precision={4}
                    decimalSeparator=","
                    placeholder="Contoh: 1 untuk IDR, 2180 untuk USD"
                    style={{ width: '100%' }}
                    onChange={() => setRateHint('Kurs diedit manual.')}
                  />
                </Form.Item>
              </>
            ) : (
              <Form.Item label="Mata uang & kurs">
                <span className="muted">Pembelian lokal otomatis IDR dengan kurs 1.</span>
              </Form.Item>
            )}
          </FormSection>

          <details className="form-optional-details">
            <summary>Detail lainnya (opsional)</summary>
            <FormSection
              title="Detail pembelian"
              description="Tanggal, catatan, dan invoice bisa diisi sekarang atau nanti."
            >
              <Form.Item
                name="purchaseBatchId"
                label="Batch pengiriman (opsional)"
                extra="Untuk pengiriman impor. Pembelian langsung tidak wajib memakai batch; jika dipilih, tipe mengikuti batch."
              >
                <Select
                  showSearch
                  optionFilterProp="label"
                  allowClear
                  placeholder="Tanpa batch / pilih batch"
                  onChange={(batchId) => {
                    const selected = (batches.data ?? []).find((row) => row.id === batchId)
                    if (selected?.purchaseType) {
                      form.setFieldsValue({
                        purchaseType: selected.purchaseType,
                        ...(selected.purchaseType === 'local'
                          ? { currency: 'IDR', exchangeRate: 1 }
                          : {}),
                      })
                      setRateHint(
                        selected.purchaseType === 'local'
                          ? 'Pembelian lokal otomatis IDR dengan kurs 1.'
                          : 'Terisi otomatis saat online setelah memilih mata uang; bisa diedit manual.'
                      )
                    }
                  }}
                  options={(batches.data ?? []).map((row) => {
                    const type =
                      row.purchaseType === 'import'
                        ? 'Impor'
                        : row.purchaseType === 'local'
                          ? 'Lokal'
                          : null
                    return {
                      value: row.id,
                      label: `${row.batchNumber ?? row.name}${type ? ` · ${type}` : ''}`,
                    }
                  })}
                />
              </Form.Item>
              <Form.Item name="invoiceDate" label="Tanggal invoice (opsional)">
                <DatePicker
                  format="DD MMM YYYY"
                  placeholder="Pilih tanggal invoice"
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item name="dueDate" label="Jatuh tempo (opsional)">
                <DatePicker
                  format="DD MMM YYYY"
                  placeholder="Pilih tanggal"
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <div className="form-span-2">
                <Form.Item name="notes" label="Catatan (opsional)" style={{ marginBottom: 0 }}>
                  <Input.TextArea
                    rows={3}
                    maxLength={500}
                    showCount
                    placeholder="Konteks pembelian, termin, atau instruksi pengiriman"
                  />
                </Form.Item>
              </div>
              <div className="form-span-2">
                <Form.Item
                  name="supplierInvoiceNumber"
                  label="Nomor invoice supplier (opsional)"
                  extra="Boleh dikosongkan; membantu pencarian dan deteksi duplikat."
                  style={{ marginBottom: 0 }}
                >
                  <Input maxLength={120} placeholder="Contoh: INV-2026-001" />
                </Form.Item>
              </div>
            </FormSection>
          </details>
        </Form>
      </Modal>

      <Modal
        title="Tambah toko baru"
        open={supplierOpen}
        onCancel={() => setSupplierOpen(false)}
        onOk={() => supplierForm.submit()}
        okText="Simpan toko"
        cancelText="Batal"
        confirmLoading={createSupplier.isPending}
        destroyOnHidden
        width={480}
        className="app-modal"
      >
        <Form
          form={supplierForm}
          layout="vertical"
          onFinish={(values) => createSupplier.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(supplierForm, errorInfo)}
        >
          <Form.Item
            name="name"
            label="Nama toko / supplier"
            extra="Toko langsung tersedia dan otomatis dipilih untuk pembelian ini."
            rules={[{ required: true, message: 'Isi nama toko atau supplier.' }]}
          >
            <Input maxLength={255} placeholder="Contoh: Toko Sinar Jaya" />
          </Form.Item>
          <Form.Item
            name="code"
            label="Kode (opsional)"
            extra="Kosongkan untuk membuat kode otomatis."
          >
            <Input maxLength={255} placeholder="Contoh: SUP-001" />
          </Form.Item>
          <Form.Item name="city" label="Kota (opsional)">
            <Input maxLength={255} placeholder="Contoh: Jakarta" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Tambah produk / SKU baru"
        open={productOpen}
        onCancel={() => setProductOpen(false)}
        onOk={() => productForm.submit()}
        okText="Simpan produk"
        cancelText="Batal"
        confirmLoading={createProduct.isPending}
        destroyOnHidden
        width={480}
        className="app-modal"
      >
        <Form
          form={productForm}
          layout="vertical"
          onFinish={(values) => createProduct.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(productForm, errorInfo)}
        >
          <Form.Item
            name="name"
            label="Nama produk / SKU"
            rules={[{ required: true, message: 'Isi nama produk.' }]}
          >
            <Input maxLength={255} placeholder="Contoh: Mug keramik 300 ml" />
          </Form.Item>
          <Form.Item
            name="code"
            label="Kode SKU (opsional)"
            extra="Kosongkan untuk membuat kode SKU otomatis."
          >
            <Input maxLength={255} placeholder="Contoh: MUG-300-WHT" />
          </Form.Item>
          <Form.Item name="variantName" label="Varian awal (opsional)">
            <Input maxLength={120} placeholder="Contoh: Putih" />
          </Form.Item>
          <Form.Item name="variantCode" label="Kode varian (opsional)">
            <Input maxLength={120} placeholder="Contoh: WHT" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Tambah varian${selectedProduct ? ` · ${selectedProduct.name}` : ''}`}
        open={variantOpen}
        onCancel={() => setVariantOpen(false)}
        onOk={() => variantForm.submit()}
        okText="Simpan varian"
        cancelText="Batal"
        confirmLoading={createVariant.isPending}
        destroyOnHidden
        width={480}
        className="app-modal"
      >
        <Form
          form={variantForm}
          layout="vertical"
          onFinish={(values) => createVariant.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(variantForm, errorInfo)}
        >
          <Form.Item
            name="name"
            label="Nama varian"
            rules={[{ required: true, message: 'Isi nama varian.' }]}
          >
            <Input maxLength={120} placeholder="Contoh: Putih" />
          </Form.Item>
          <Form.Item name="code" label="Kode varian (opsional)">
            <Input maxLength={120} placeholder="Contoh: WHT" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title="Lengkapi invoice & catatan"
        open={infoOpen}
        onCancel={() => setInfoOpen(false)}
        onOk={() => infoForm.submit()}
        okText="Simpan"
        cancelText="Batal"
        confirmLoading={updateInfo.isPending}
        destroyOnHidden
        width={520}
        className="app-modal"
      >
        <Form form={infoForm} layout="vertical" onFinish={(values) => updateInfo.mutate(values)}>
          <Form.Item
            name="supplierInvoiceNumber"
            label="Nomor invoice supplier (opsional)"
            extra="Boleh dikosongkan; bisa diisi kapan saja setelah pembelian dibuat."
          >
            <Input maxLength={120} placeholder="Contoh: INV-2026-001" />
          </Form.Item>
          <Form.Item name="invoiceDate" label="Tanggal invoice (opsional)">
            <DatePicker
              format="DD MMM YYYY"
              placeholder="Pilih tanggal invoice"
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="dueDate" label="Jatuh tempo (opsional)">
            <DatePicker
              format="DD MMM YYYY"
              placeholder="Pilih tanggal"
              style={{ width: '100%' }}
            />
          </Form.Item>
          <Form.Item name="notes" label="Catatan (opsional)" style={{ marginBottom: 0 }}>
            <Input.TextArea
              rows={3}
              maxLength={500}
              showCount
              placeholder="Konteks pembelian, termin, atau instruksi pengiriman"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={current?.internalNumber ?? 'Rincian pembelian'}
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        size={mobile ? '100%' : 760}
        destroyOnHidden
        className="app-drawer"
        footer={
          current && (
            <div className="drawer-sticky-footer">
              <Button onClick={() => setSelectedId(null)}>Tutup</Button>
              {current.status !== 'cancelled' && (
                <Button icon={<Pencil size={16} />} onClick={() => setInfoOpen(true)}>
                  Lengkapi invoice &amp; catatan
                </Button>
              )}
              {current.status === 'draft' && (
                <>
                  <ConfirmAction
                    title={`Batalkan ${current.internalNumber}?`}
                    description="Pembelian yang belum diselesaikan akan dibatalkan."
                    okText="Batalkan pembelian"
                    danger
                    onConfirm={() => action.mutate({ path: 'cancel' })}
                  >
                    Batalkan
                  </ConfirmAction>
                  <ConfirmAction
                    title={`Selesaikan pembelian ${current.internalNumber}?`}
                    description="Setelah diselesaikan, rincian pembelian dikunci dan menjadi data resmi. Tindakan ini tidak bisa dibatalkan."
                    okText="Ya, selesaikan"
                    type="primary"
                    loading={action.isPending}
                    onConfirm={() => action.mutate({ path: 'finalize' })}
                  >
                    Selesaikan
                  </ConfirmAction>
                </>
              )}
            </div>
          )
        }
      >
        {detail.isError && (
          <Alert
            type="error"
            showIcon
            message="Rincian gagal dimuat"
            description={(detail.error as Error).message}
          />
        )}

        {current && (
          <>
            <WorkflowSteps
              steps={['Belum selesai', 'Diselesaikan', 'Rincian pembelian']}
              completed={current.status === 'finalized' ? 3 : current.status === 'draft' ? 1 : 0}
            />

            <div className="drawer-summary">
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Status</span>
                <span className="drawer-summary__value">
                  <StatusTag status={current.status} />
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Batch pengiriman</span>
                <span className="drawer-summary__value">
                  {current.batch?.batchNumber ?? 'Langsung'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Supplier</span>
                <span className="drawer-summary__value">{current.supplier?.name ?? '-'}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Invoice</span>
                <span className="drawer-summary__value">
                  {current.supplierInvoiceNumber ?? '-'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Tanggal invoice</span>
                <span className="drawer-summary__value">
                  {current.invoiceDate ? formatDate(current.invoiceDate) : '-'}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Total</span>
                <span className="drawer-summary__value drawer-summary__value--amount">
                  {formatCurrency(current.totalAmount, current.currency)}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Sudah dibayar</span>
                <span className="drawer-summary__value drawer-summary__value--amount">
                  {formatCurrency(current.totalPaid, current.currency)}
                </span>
              </div>
            </div>

            {current.status === 'draft' ? (
              <>
                <Alert
                  type="info"
                  showIcon
                  message="Tujuan barang otomatis"
                  description="Semua barang diarahkan ke gudang dan divisi default. Penyelesaian tidak bisa dibatalkan."
                  style={{ marginBottom: 16 }}
                />

                <section className="drawer-section">
                  <div className="drawer-section__heading">
                    <h3>Barang belum selesai</h3>
                    <span className="muted tabular">{draftItems.length} item</span>
                  </div>

                  {mobile ? (
                    <div className="item-list">
                      {draftItems.map((row) => (
                        <div className="item-row" key={row.id}>
                          <div className="item-row__main">
                            <span className="item-row__title">{row.product?.name ?? 'Produk'}</span>
                            <span className="item-row__meta">
                              {formatQuantity(row.qty)} ×{' '}
                              {formatCurrency(row.pricePerUnit, current.currency)}
                              {variantLabel(row.variant, row.variantName, row.variantCode)
                                ? ` · varian ${variantLabel(row.variant, row.variantName, row.variantCode)}`
                                : ''}
                              {row.purchaseRequestItem?.purchaseRequest?.requestNumber
                                ? ` · PR ${row.purchaseRequestItem.purchaseRequest.requestNumber}`
                                : ''}
                            </span>
                          </div>
                          <Button
                            type="text"
                            danger
                            icon={<Trash2 size={16} />}
                            aria-label={`Hapus ${row.product?.name ?? 'item'}`}
                            onClick={() =>
                              confirm({
                                title: `Hapus ${row.product?.name ?? 'item ini'}?`,
                                description: 'Item akan dihapus dari draft pembelian ini.',
                                okText: 'Hapus item',
                                danger: true,
                                onConfirm: () => removeItem.mutate(row.id),
                              })
                            }
                          />
                        </div>
                      ))}
                      {draftItems.length === 0 && (
                        <p className="muted">
                          Belum ada barang. Tambahkan barang pertama di bawah.
                        </p>
                      )}
                    </div>
                  ) : (
                    <Table
                      rowKey="id"
                      size="small"
                      loading={detail.isLoading}
                      dataSource={draftItems}
                      columns={itemColumns}
                      pagination={false}
                      locale={{ emptyText: 'Belum ada barang.' }}
                    />
                  )}
                </section>

                <section className="drawer-section">
                  <div className="drawer-section__heading">
                    <h3>Tambah barang</h3>
                  </div>
                  <Form
                    form={itemForm}
                    layout="vertical"
                    onFinish={(values) => addItem.mutate(values)}
                    className="item-form"
                  >
                    <div className="form-span-2">
                      <Form.Item
                        name="productId"
                        label="Produk"
                        rules={[{ required: true, message: 'Pilih produk.' }]}
                      >
                        <Select
                          showSearch
                          optionFilterProp="label"
                          placeholder="Cari produk"
                          open={productSelectOpen}
                          onOpenChange={setProductSelectOpen}
                          onSearch={setProductSearch}
                          filterOption={false}
                          onChange={() =>
                            itemForm.setFieldsValue({
                              variantId: undefined,
                              purchaseRequestItemId: undefined,
                            })
                          }
                          options={(products.data ?? []).map((row) => ({
                            value: row.id,
                            label: `${row.name} (${row.code ?? '-'})`,
                          }))}
                          popupRender={(menu) => (
                            <>
                              {menu}
                              <Divider style={{ margin: '8px 0' }} />
                              <Button
                                type="text"
                                icon={<Plus size={16} />}
                                style={{ width: '100%', textAlign: 'left' }}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => {
                                  setProductSelectOpen(false)
                                  setProductOpen(true)
                                }}
                              >
                                Tambah produk / SKU baru
                              </Button>
                              <Button
                                type="text"
                                style={{ width: '100%', textAlign: 'left' }}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => productImageInputRef.current?.click()}
                              >
                                Cari produk dengan foto
                              </Button>
                            </>
                          )}
                        />
                      </Form.Item>
                    </div>
                    <input
                      ref={productImageInputRef}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        if (file) void searchProductByImage(file)
                      }}
                    />
                    {selectedProductId && (
                      <Button
                        type="link"
                        icon={<Plus size={15} />}
                        onClick={() => {
                          variantForm.resetFields()
                          setVariantOpen(true)
                        }}
                        style={{ paddingInline: 0, marginBottom: 12 }}
                      >
                        Tambah varian untuk SKU ini
                      </Button>
                    )}
                    {selectedProduct?.variants?.length ? (
                      <Form.Item name="variantId" label="Varian warna/atribut (opsional)">
                        <Select
                          allowClear
                          showSearch
                          optionFilterProp="label"
                          placeholder="Pilih varian"
                          onChange={() =>
                            itemForm.setFieldValue('purchaseRequestItemId', undefined)
                          }
                          options={(selectedProduct.variants ?? []).map((variant) => ({
                            value: variant.id,
                            label: `${variant.name}${variant.code ? ` (${variant.code})` : ''}`,
                          }))}
                        />
                      </Form.Item>
                    ) : null}
                    <Form.Item
                      name="purchaseRequestItemId"
                      label="Tautkan ke permintaan pembelian (opsional)"
                      extra={
                        selectedProductId
                          ? matchingRequestItems.length > 0
                            ? 'Kosongkan untuk pembelian langsung tanpa permintaan pembelian.'
                            : 'Tidak ada permintaan pembelian yang cocok dengan produk/varian ini. Pembelian tetap bisa dibuat tanpa permintaan.'
                          : 'Pilih produk terlebih dahulu, atau kosongkan untuk pembelian langsung.'
                      }
                    >
                      <Select
                        allowClear
                        showSearch
                        optionFilterProp="label"
                        placeholder="Tanpa permintaan pembelian"
                        disabled={matchingRequestItems.length === 0}
                        options={matchingRequestItems.map((row) => {
                          const remaining = Number(row.approvedQty) - Number(row.fulfilledQty ?? 0)
                          const variant = variantLabel(row.variant)
                          return {
                            value: row.id,
                            label: `${row.purchaseRequest?.requestNumber ?? 'PR'} · ${row.product?.name ?? 'Produk'}${variant ? ` - ${variant}` : ''} · sisa ${formatQuantity(remaining)}`,
                          }
                        })}
                      />
                    </Form.Item>
                    <Form.Item
                      name="qty"
                      label="Jumlah"
                      rules={[{ required: true, message: 'Isi jumlah.' }]}
                    >
                      <InputNumber
                        min={1}
                        precision={0}
                        inputMode="numeric"
                        placeholder="Contoh: 10"
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                    <Form.Item
                      name="pricePerUnit"
                      label="Harga satuan"
                      rules={[{ required: true, message: 'Isi harga satuan.' }]}
                    >
                      <InputNumber
                        min={0}
                        precision={2}
                        decimalSeparator=","
                        placeholder="Contoh: 125000"
                        style={{ width: '100%' }}
                      />
                    </Form.Item>
                    <Form.Item
                      label="Tujuan barang"
                      extra="Otomatis — semua barang masuk ke gudang dan divisi default."
                    >
                      <span className="muted">
                        {defaultWarehouse?.name ?? 'Gudang impor belum tersedia'}
                        {defaultDivision ? ` · ${defaultDivision.name}` : ''}
                      </span>
                    </Form.Item>
                    <div className="form-span-2">
                      <Button
                        type="primary"
                        htmlType="submit"
                        loading={addItem.isPending}
                        icon={<Plus size={16} />}
                        block
                      >
                        Tambah barang
                      </Button>
                    </div>
                  </Form>
                </section>
              </>
            ) : (
              <section className="drawer-section">
                <div className="drawer-section__heading">
                  <h3>Rincian pembelian</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="muted tabular">{details.length} rincian</span>
                    {current.status === 'finalized' && (
                      <Button
                        size="small"
                        icon={<Ruler size={14} />}
                        onClick={() => router.visit(`/purchase-batches/${current.id}`)}
                      >
                        Pengukuran sebelum inbound
                      </Button>
                    )}
                  </div>
                </div>

                {mobile ? (
                  <div className="item-list">
                    {details.map((row) => (
                      <div className="item-row" key={row.id}>
                        <div className="item-row__main">
                          <span className="item-row__title">{row.product?.name ?? 'Produk'}</span>
                          <span className="item-row__meta">
                            {formatQuantity(row.qty)} unit · kode {row.code ?? '-'}
                            {variantLabel(row.variant, row.variantName, row.variantCode)
                              ? ` · varian ${variantLabel(row.variant, row.variantName, row.variantCode)}`
                              : ''}
                            {' · '}
                            {row.measurementStatus === 'completed'
                              ? (measurementSummary(row.measurement ?? row.measurements?.[0]) ??
                                'Ukur selesai')
                              : row.measurementStatus === 'not_required'
                                ? 'Ukur tidak perlu'
                                : 'Belum diukur — wajib sebelum inbound'}
                          </span>
                        </div>
                        <span className="item-row__amount">
                          {formatCurrency(row.totalPrice ?? 0, current.currency)}
                        </span>
                      </div>
                    ))}
                    {details.length === 0 && <p className="muted">Belum ada detail.</p>}
                  </div>
                ) : (
                  <Table
                    rowKey="id"
                    size="small"
                    loading={detail.isLoading}
                    dataSource={details}
                    columns={detailColumns}
                    pagination={false}
                    locale={{ emptyText: 'Belum ada detail.' }}
                  />
                )}
              </section>
            )}

            {(current.fieldPhotos?.length ?? 0) > 0 && (
              <section className="drawer-section">
                <div className="drawer-section__heading">
                  <h3>Foto lapangan</h3>
                  <span className="muted tabular">{current.fieldPhotos?.length ?? 0} foto</span>
                </div>
                <div className="detail-field-photos">
                  {(current.fieldPhotos ?? []).map((photo) => {
                    const detailRow = details.find((row) => row.id === photo.purchaseDetailId)
                    return (
                      <figure key={photo.photoId} className="detail-field-photo">
                        <Image
                          src={`/api/purchasing/capture/photos/${photo.photoId}`}
                          alt={`Foto ${fieldPhotoSideLabel[photo.side] ?? photo.side} ${detailRow?.product?.name ?? 'item'}`}
                          width={160}
                          height={160}
                          style={{ objectFit: 'cover', borderRadius: 8 }}
                        />
                        <figcaption>
                          <strong>{detailRow?.product?.name ?? 'Item'}</strong>
                          <span>{fieldPhotoSideLabel[photo.side] ?? photo.side}</span>
                        </figcaption>
                      </figure>
                    )
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </Drawer>
    </Page>
  )
}

SupplierPurchasesPage.layout = [AppLayout]
