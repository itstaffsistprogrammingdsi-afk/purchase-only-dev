import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  App,
  Button,
  Form,
  Image,
  Input,
  InputNumber,
  Modal,
  Progress,
  Segmented,
  Select,
  Skeleton,
  Tabs,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ArrowLeft, Ruler } from 'lucide-react'
import { router, usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import EmptyState from '~/components/empty_state'
import ErrorState from '~/components/error_state'
import StatCard from '~/components/stat_card'
import StatusTag from '~/components/status_tag'
import AuditTimeline, { type AuditEventRow } from '~/components/audit_timeline'
import PhotoMeasureAnalyzer from '~/components/photo_measure_analyzer'
import { apiGet, apiSend, formatCurrency, formatDateTime, formatQuantity } from '~/lib/api'
import { countryName } from '@shared/countries'

const fieldPhotoSideLabel: Record<string, string> = {
  top: 'Atas',
  bottom: 'Bawah',
  left: 'Kiri',
  right: 'Kanan',
  front: 'Depan',
  back: 'Belakang',
  ruler: 'Penggaris',
  documentation: 'Dokumentasi',
}

type DetailMeasurement = {
  id: string
  lengthMm: number | null
  widthMm: number | null
  heightMm: number | null
  diameterMm: number | null
  cbmPerUnit: number | null
  method?: string | null
  source?: string | null
  notes?: string | null
}

const measureRoles = [
  'superadmin',
  'procurement',
  'main_warehouse_staff',
  'main_warehouse_supervisor',
  'branch_warehouse_staff',
]

const shapeOptions = [
  { value: 'box', label: 'Kotak (panjang × lebar × tinggi)' },
  { value: 'cylinder', label: 'Tabung (diameter × tinggi)' },
  { value: 'sphere', label: 'Bola (diameter)' },
  { value: 'irregular', label: 'Tidak beraturan' },
]

type MeasureFormValues = {
  shape: 'box' | 'cylinder' | 'sphere' | 'irregular'
  lengthMm?: number
  widthMm?: number
  heightMm?: number
  diameterMm?: number
  cbmPerUnit?: number
  notes?: string
  source?: 'warehouse' | 'web_photo'
}

function variantLabel(row: DetailRow) {
  const name = row.variant?.name ?? row.variantName
  if (!name) return null
  const code = row.variant?.code ?? row.variantCode
  return code ? `${name} (${code})` : name
}

function measurementSummary(measurement?: DetailMeasurement | null) {
  if (!measurement) return null
  const parts: string[] = []
  const fmt = (value: number | null) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
    return String(Math.round(value * 10) / 10)
  }
  const length = fmt(measurement.lengthMm)
  const width = fmt(measurement.widthMm)
  const height = fmt(measurement.heightMm)
  const diameter = fmt(measurement.diameterMm)
  if (length && width && height) parts.push(`${length} × ${width} × ${height} mm`)
  else if (diameter && height) parts.push(`⌀ ${diameter} × ${height} mm`)
  else if (diameter) parts.push(`⌀ ${diameter} mm`)
  else if (length || width || height)
    parts.push([length, width, height].filter(Boolean).join(' × ') + ' mm')
  const cbm = Number(measurement.cbmPerUnit ?? 0)
  if (cbm > 0) parts.push(`CBM ${cbm.toFixed(6)}`)
  return parts.join(' · ') || null
}

function measurementRequestLabel(status: string | null | undefined) {
  if (status === 'submitted') return 'Menunggu persetujuan Master Data'
  if (status === 'fulfilled') return 'Disetujui ke Master Data'
  if (status === 'rejected') return 'Pengajuan ukuran ditolak'
  return null
}

type DetailRow = {
  id: string
  product?: { id: string; code: string; name: string; shape?: string | null } | null
  variant?: { id: string; name: string; code?: string | null } | null
  variantName?: string | null
  variantCode?: string | null
  supplier?: { id: string; name: string } | null
  supplierPurchase?: {
    id: string
    internalNumber: string
    status: string
    currency: string
  } | null
  targetWarehouse?: { id: string; name: string } | null
  targetDivision?: { id: string; name: string } | null
  orderedQty: number
  receivedQty: number
  remainingQty: number
  storedQty: number
  receivedPercent: number
  storedPercent: number
  hasDestination: boolean
  hasCode: boolean
  status: string
  measurementStatus?: 'pending' | 'completed' | 'not_required' | null
  measurement?: DetailMeasurement | null
  measurementRequest?: { id: string; status: string; updatedAt?: string | null } | null
  cbmPerUnit?: number
  totalCbm?: number
  markingCodes: string[]
}

type SupplierPurchaseRow = {
  id: string
  internalNumber: string
  status: string
  currency: string
  totalAmount: string
  createdAt: string
  supplier?: { name: string } | null
}

type MarkingCodeRow = {
  id: string
  code: string
  purchaseBatch: string | null
  totalCbm: string | null
  cartonQty: number | null
  createdAt: string
  supplier?: { name: string } | null
  details: { id: string }[]
}

type PurchaseDetailBundle = {
  purchase: {
    id: string
    batchNumber: string | null
    purchaseNumber: string | null
    purchaseType: string
    country: string | null
    countries: string[] | null
    departureDate: string | null
    exchangeRate: string | null
    targetCbm: string
    grandTotalCbm: string
    createdAt: string | null
  }
  monitoring: {
    orderedQty: number
    receivedQty: number
    remainingQty: number
    storedQty: number
    receivedPercent: number
    storedPercent: number
    detailsTotal: number
    receivedDetails: number
    fullyStoredDetails: number
    pendingDetails: number
  }
  details: DetailRow[]
  fieldPhotos: {
    purchaseDetailId: string
    captureItemId: string
    photoId: string
    side: string
  }[]
  supplierPurchases: SupplierPurchaseRow[]
  markingCodes: MarkingCodeRow[]
  auditEvents: AuditEventRow[]
}

export default function PurchaseDetailPage() {
  const page = usePage()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const role = page.props.user?.role ?? ''
  const canMeasure = measureRoles.includes(role)
  const purchaseId = (page.props as unknown as { purchaseId?: string }).purchaseId ?? ''
  const [measureDetail, setMeasureDetail] = useState<DetailRow | null>(null)
  const [measureTab, setMeasureTab] = useState<'photo' | 'manual'>('photo')
  const [measureSource, setMeasureSource] = useState<'warehouse' | 'web_photo'>('warehouse')
  const [photoApplied, setPhotoApplied] = useState(false)
  const [detailTab, setDetailTab] = useState('details')
  const [measureForm] = Form.useForm<MeasureFormValues>()
  const measureShape = Form.useWatch('shape', measureForm) ?? 'box'
  const detail = useQuery({
    queryKey: ['purchase-detail', purchaseId],
    queryFn: () => apiGet<PurchaseDetailBundle>(`/api/purchases/${purchaseId}`),
    enabled: Boolean(purchaseId),
  })

  const saveMeasurement = useMutation({
    mutationFn: ({ detailId, values }: { detailId: string; values: MeasureFormValues }) =>
      apiSend<{ masterDataRequest?: { id: string; status: string } | null }>(
        'PUT',
        `/api/purchases/${detailId}/measurement`,
        values
      ),
    onSuccess: async (result) => {
      message.success(
        result.masterDataRequest
          ? 'Pengukuran tersimpan. Pengajuan perubahan ukuran menunggu persetujuan Master Data.'
          : 'Pengukuran tersimpan dan sudah sesuai dengan Master Data.'
      )
      setMeasureDetail(null)
      await queryClient.invalidateQueries({ queryKey: ['purchase-detail', purchaseId] })
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openMeasurement(row: DetailRow) {
    setMeasureDetail(row)
    setMeasureTab('photo')
    setMeasureSource('warehouse')
    setPhotoApplied(false)
    const measurement = row.measurement
    const productShape = row.product?.shape
    const shape: MeasureFormValues['shape'] =
      productShape === 'box' ||
      productShape === 'cylinder' ||
      productShape === 'sphere' ||
      productShape === 'irregular'
        ? productShape
        : 'box'
    measureForm.setFieldsValue({
      shape,
      lengthMm: measurement?.lengthMm ?? undefined,
      widthMm: measurement?.widthMm ?? undefined,
      heightMm: measurement?.heightMm ?? undefined,
      diameterMm: measurement?.diameterMm ?? undefined,
      cbmPerUnit: undefined,
      notes: measurement?.notes ?? undefined,
    })
  }

  const data = detail.data
  const measureFieldPhotos =
    measureDetail && data
      ? data.fieldPhotos
          .filter((photo) => photo.purchaseDetailId === measureDetail.id)
          .map((photo) => ({
            id: photo.photoId,
            side: photo.side,
            label: fieldPhotoSideLabel[photo.side] ?? photo.side,
            url: `/api/purchases/${purchaseId}/field-photos/${photo.photoId}`,
          }))
      : []

  const detailColumns: ColumnsType<DetailRow> = [
    {
      title: 'Produk',
      key: 'product',
      width: 240,
      render: (_, row) => {
        const variant = variantLabel(row)
        return (
          <div className="product-cell__text">
            <span className="product-cell__name">{row.product?.name ?? '-'}</span>
            <span className="product-cell__meta">
              {row.product?.code ?? '-'}
              {variant ? ` · ${variant}` : ''}
            </span>
          </div>
        )
      },
    },
    {
      title: 'Tujuan',
      key: 'destination',
      width: 190,
      render: (_, row) => (
        <div className="product-cell__text">
          <span>{row.targetWarehouse?.name ?? 'Belum diisi'}</span>
          <span className="product-cell__meta">{row.targetDivision?.name ?? 'Belum diisi'}</span>
        </div>
      ),
    },
    {
      title: 'Jumlah',
      dataIndex: 'orderedQty',
      key: 'orderedQty',
      align: 'right',
      width: 90,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Diterima',
      key: 'received',
      width: 150,
      render: (_, row) => (
        <div className="monitor-cell">
          <span className="tabular">
            {formatQuantity(row.receivedQty)} / {formatQuantity(row.orderedQty)}
          </span>
          <Progress percent={Math.round(row.receivedPercent)} size="small" showInfo={false} />
        </div>
      ),
    },
    {
      title: 'Sisa',
      dataIndex: 'remainingQty',
      key: 'remainingQty',
      align: 'right',
      width: 90,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Tersimpan',
      key: 'stored',
      width: 150,
      render: (_, row) => (
        <div className="monitor-cell">
          <span className="tabular">
            {formatQuantity(row.storedQty)} / {formatQuantity(row.receivedQty)}
          </span>
          <Progress percent={Math.round(row.storedPercent)} size="small" showInfo={false} />
        </div>
      ),
    },
    {
      title: 'Pengukuran gudang',
      key: 'measurement',
      width: 200,
      render: (_, row) => {
        const summary =
          row.measurementStatus === 'completed' ? measurementSummary(row.measurement) : null
        const requestLabel = measurementRequestLabel(row.measurementRequest?.status)
        return (
          <div className="product-cell__text">
            <span>
              {row.measurementStatus === 'completed'
                ? 'Selesai'
                : row.measurementStatus === 'not_required'
                  ? 'Tidak perlu'
                  : 'Belum diukur'}
            </span>
            {row.measurementStatus === 'pending' && (
              <span className="product-cell__meta">Wajib sebelum inbound</span>
            )}
            {summary && <span className="product-cell__meta">{summary}</span>}
            {requestLabel && <span className="product-cell__meta">{requestLabel}</span>}
          </div>
        )
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 150,
      render: (status: string) => <StatusTag status={status} />,
    },
    ...(canMeasure
      ? [
          {
            title: 'Aksi',
            key: 'actions',
            width: 120,
            align: 'right' as const,
            render: (_: unknown, row: DetailRow) => (
              <Button size="small" icon={<Ruler size={14} />} onClick={() => openMeasurement(row)}>
                {row.measurementStatus === 'completed' ? 'Ubah' : 'Ukur'}
              </Button>
            ),
          },
        ]
      : []),
  ]

  const supplierColumns: ColumnsType<SupplierPurchaseRow> = [
    {
      title: 'Nomor',
      dataIndex: 'internalNumber',
      key: 'internalNumber',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: 'Supplier',
      key: 'supplier',
      render: (_, row) => row.supplier?.name ?? '-',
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
      width: 170,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Button size="small" onClick={() => router.visit(`/supplier-purchases?purchase=${row.id}`)}>
          Buka
        </Button>
      ),
    },
  ]

  const markingColumns: ColumnsType<MarkingCodeRow> = [
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      render: (value: string) => (
        <span className="mono" style={{ fontSize: 12 }}>
          {value}
        </span>
      ),
    },
    {
      title: 'Supplier',
      key: 'supplier',
      width: 180,
      render: (_, row) => row.supplier?.name ?? '-',
    },
    {
      title: 'Total volume (CBM)',
      dataIndex: 'totalCbm',
      key: 'totalCbm',
      align: 'right',
      width: 110,
      render: (value: string | null) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Karton',
      dataIndex: 'cartonQty',
      key: 'cartonQty',
      align: 'right',
      width: 90,
      render: (value: number | null) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Dibuat',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
  ]

  const isDirectPurchase = Boolean(data?.purchase.batchNumber?.startsWith('DIRECT/'))
  const title = data?.purchase.batchNumber
    ? isDirectPurchase
      ? 'Pembelian langsung'
      : `Batch ${data.purchase.batchNumber}`
    : 'Rincian pembelian'

  return (
    <Page
      title={title}
      description="Pantau barang yang dipesan, diterima, disimpan, kode label, dan riwayat perubahan."
      actions={
        <Button icon={<ArrowLeft size={16} />} onClick={() => router.visit('/purchase-batches')}>
          Kembali
        </Button>
      }
    >
      {detail.isError && (
        <ErrorState
          title="Rincian pembelian gagal dimuat"
          description={(detail.error as Error).message}
          action={<Button onClick={() => detail.refetch()}>Coba lagi</Button>}
        />
      )}

      {detail.isLoading && (
        <div className="panel-card">
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      )}

      {data && (
        <>
          <section className="panel-card purchase-identity">
            <div>
              <span className="data-card__eyebrow">
                {data.purchase.batchNumber?.startsWith('DIRECT/')
                  ? 'Pembelian langsung'
                  : 'Batch pengiriman'}
              </span>
              <h2 className="purchase-identity__title">
                {data.purchase.batchNumber?.startsWith('DIRECT/')
                  ? 'Tanpa batch'
                  : data.purchase.batchNumber}
              </h2>
              <p className="muted">
                {data.purchase.purchaseType === 'import' ? 'Impor' : 'Lokal'}
                {data.purchase.countries?.length
                  ? ` · ${data.purchase.countries.map(countryName).join(', ')}`
                  : data.purchase.country
                    ? ` · ${countryName(data.purchase.country)}`
                    : ''}
                {data.purchase.departureDate
                  ? ` · berangkat ${formatDateTime(data.purchase.departureDate)}`
                  : ''}
              </p>
            </div>
            <dl className="purchase-identity__meta">
              <div>
                <dt>Target volume (CBM)</dt>
                <dd className="tabular">{formatQuantity(data.purchase.targetCbm)}</dd>
              </div>
              <div>
                <dt>Total volume (CBM)</dt>
                <dd className="tabular">{formatQuantity(data.purchase.grandTotalCbm)}</dd>
              </div>
              <div>
                <dt>Jumlah rincian</dt>
                <dd className="tabular">{data.monitoring.detailsTotal}</dd>
              </div>
              <div>
                <dt>Dibuat</dt>
                <dd>{data.purchase.createdAt ? formatDateTime(data.purchase.createdAt) : '-'}</dd>
              </div>
            </dl>
          </section>

          <div className="stats-grid monitoring-stats">
            <StatCard
              label="Dipesan"
              value={formatQuantity(data.monitoring.orderedQty)}
              hint={`${data.monitoring.detailsTotal} rincian pembelian`}
            />
            <StatCard
              label="Diterima"
              value={formatQuantity(data.monitoring.receivedQty)}
              hint={`${data.monitoring.receivedDetails} rincian sudah diterima`}
              tone="success"
            />
            <StatCard
              label="Sisa"
              value={formatQuantity(data.monitoring.remainingQty)}
              hint={`${data.monitoring.pendingDetails} rincian belum lengkap`}
              tone="warning"
            />
            <StatCard
              label="Tersimpan"
              value={formatQuantity(data.monitoring.storedQty)}
              hint={`${data.monitoring.fullyStoredDetails} rincian tersimpan penuh`}
            />
          </div>

          <section className="panel-card monitoring-panel">
            <div className="section-heading">
              <h2>Progres penerimaan dan penyimpanan</h2>
            </div>
            <div className="monitor-progress">
              <div>
                <div className="progress-list__meta">
                  <span>Diterima dari dipesan</span>
                  <span className="tabular">{Math.round(data.monitoring.receivedPercent)}%</span>
                </div>
                <Progress percent={Math.round(data.monitoring.receivedPercent)} showInfo={false} />
              </div>
              <div>
                <div className="progress-list__meta">
                  <span>Tersimpan dari diterima</span>
                  <span className="tabular">{Math.round(data.monitoring.storedPercent)}%</span>
                </div>
                <Progress percent={Math.round(data.monitoring.storedPercent)} showInfo={false} />
              </div>
            </div>
          </section>

          <div className="detail-tabs-mobile">
            <Select
              aria-label="Pilih bagian rincian"
              value={detailTab}
              onChange={setDetailTab}
              options={[
                { value: 'details', label: `Rincian (${data.details.length})` },
                {
                  value: 'supplier-purchases',
                  label: `Pembelian (${data.supplierPurchases.length})`,
                },
                { value: 'marking-codes', label: `Kode label (${data.markingCodes.length})` },
                { value: 'field-photos', label: `Foto lapangan (${data.fieldPhotos.length})` },
                { value: 'audit', label: `Riwayat (${data.auditEvents.length})` },
              ]}
            />
          </div>
          <Tabs
            className="detail-tabs"
            activeKey={detailTab}
            onChange={setDetailTab}
            items={[
              {
                key: 'details',
                label: `Rincian (${data.details.length})`,
                children: (
                  <DataTable
                    rows={data.details}
                    columns={detailColumns}
                    rowKey="id"
                    emptyTitle="Belum ada rincian pembelian"
                    emptyDescription="Rincian pembelian dibuat setelah pembelian diselesaikan."
                    mobileCard={(row) => (
                      <>
                        <div className="data-card__head">
                          <div className="data-card__identity">
                            <span className="data-card__eyebrow">Rincian pembelian</span>
                            <span className="data-card__title">{row.product?.name ?? '-'}</span>
                            <span className="data-card__subtitle">{row.product?.code ?? '-'}</span>
                          </div>
                          <StatusTag status={row.status} />
                        </div>
                        <div className="data-card__body">
                          <div className="data-card__row">
                            <span className="label">Tujuan</span>
                            <span className="value">
                              {row.targetWarehouse?.name ?? '-'} / {row.targetDivision?.name ?? '-'}
                            </span>
                          </div>
                          <div className="data-card__row">
                            <span className="label">Dipesan / diterima / sisa</span>
                            <span className="value">
                              {formatQuantity(row.orderedQty)} / {formatQuantity(row.receivedQty)} /{' '}
                              {formatQuantity(row.remainingQty)}
                            </span>
                          </div>
                          <div className="data-card__row">
                            <span className="label">Tersimpan</span>
                            <span className="value">{formatQuantity(row.storedQty)}</span>
                          </div>
                          <div className="data-card__row">
                            <span className="label">Pengukuran gudang</span>
                            <span className="value">
                              {row.measurementStatus === 'completed'
                                ? (measurementSummary(row.measurement) ?? 'Selesai')
                                : row.measurementStatus === 'not_required'
                                  ? 'Tidak perlu'
                                  : 'Belum diukur — wajib sebelum inbound'}
                              {measurementRequestLabel(row.measurementRequest?.status)
                                ? ` · ${measurementRequestLabel(row.measurementRequest?.status)}`
                                : ''}
                            </span>
                          </div>
                          {canMeasure && (
                            <div className="data-card__actions">
                              <Button
                                size="small"
                                icon={<Ruler size={14} />}
                                onClick={() => openMeasurement(row)}
                              >
                                {row.measurementStatus === 'completed'
                                  ? 'Ubah ukuran'
                                  : 'Ukur barang'}
                              </Button>
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  />
                ),
              },
              {
                key: 'supplier-purchases',
                label: `Pembelian (${data.supplierPurchases.length})`,
                children: (
                  <DataTable
                    rows={data.supplierPurchases}
                    columns={supplierColumns}
                    rowKey="id"
                    emptyTitle="Belum ada pembelian"
                    emptyDescription="Pembelian yang terhubung ke batch ini akan tampil di sini."
                    mobileCard={(row) => (
                      <>
                        <div className="data-card__head">
                          <div className="data-card__identity">
                            <span className="data-card__eyebrow">Pembelian</span>
                            <span className="data-card__title">{row.internalNumber}</span>
                            <span className="data-card__subtitle">
                              {row.supplier?.name ?? 'Supplier'}
                            </span>
                          </div>
                          <StatusTag status={row.status} />
                        </div>
                        <div className="data-card__body">
                          <div className="data-card__row">
                            <span className="label">Total</span>
                            <span className="value">
                              {formatCurrency(row.totalAmount, row.currency)}
                            </span>
                          </div>
                          <div className="data-card__row">
                            <span className="label">Dibuat</span>
                            <span className="value">{formatDateTime(row.createdAt)}</span>
                          </div>
                        </div>
                        <div className="data-card__actions">
                          <Button
                            onClick={() => router.visit(`/supplier-purchases?purchase=${row.id}`)}
                          >
                            Buka pembelian
                          </Button>
                        </div>
                      </>
                    )}
                  />
                ),
              },
              {
                key: 'marking-codes',
                label: `Kode label (${data.markingCodes.length})`,
                children:
                  data.markingCodes.length > 0 ? (
                    <DataTable
                      rows={data.markingCodes}
                      columns={markingColumns}
                      rowKey="id"
                      mobileCard={(row) => (
                        <>
                          <div className="data-card__head">
                            <div className="data-card__identity">
                              <span className="data-card__eyebrow">Kode label karton</span>
                              <span className="data-card__title mono" style={{ fontSize: 13 }}>
                                {row.code}
                              </span>
                            </div>
                          </div>
                          <div className="data-card__body">
                            <div className="data-card__row">
                              <span className="label">Supplier</span>
                              <span className="value">{row.supplier?.name ?? '-'}</span>
                            </div>
                            <div className="data-card__row">
                              <span className="label">Total volume (CBM)</span>
                              <span className="value">{formatQuantity(row.totalCbm)}</span>
                            </div>
                            <div className="data-card__row">
                              <span className="label">Dibuat</span>
                              <span className="value">{formatDateTime(row.createdAt)}</span>
                            </div>
                          </div>
                        </>
                      )}
                    />
                  ) : (
                    <EmptyState
                      title="Belum ada kode label"
                      description="Kode label karton untuk pembelian ini belum dibuat."
                      action={
                        <Button onClick={() => router.visit('/marking-codes')}>
                          Buka halaman kode label
                        </Button>
                      }
                    />
                  ),
              },
              {
                key: 'field-photos',
                label: `Foto lapangan (${data.fieldPhotos.length})`,
                children:
                  data.fieldPhotos.length > 0 ? (
                    <div className="detail-field-photos">
                      {data.fieldPhotos.map((photo) => {
                        const detailRow = data.details.find(
                          (row) => row.id === photo.purchaseDetailId
                        )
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
                  ) : (
                    <EmptyState
                      title="Belum ada foto lapangan"
                      description="Foto barang dari pembelian lapangan akan tampil di sini setelah pembelian selesai."
                    />
                  ),
              },
              {
                key: 'audit',
                label: `Riwayat (${data.auditEvents.length})`,
                children: <AuditTimeline events={data.auditEvents} />,
              },
            ]}
          />
        </>
      )}
      <Modal
        title={`Pengukuran sebelum inbound${measureDetail?.product?.name ? ` - ${measureDetail.product.name}` : ''}`}
        open={Boolean(measureDetail)}
        onCancel={() => setMeasureDetail(null)}
        onOk={() => measureForm.submit()}
        okText="Simpan pengukuran"
        cancelText="Batal"
        confirmLoading={saveMeasurement.isPending}
        destroyOnHidden={false}
        forceRender
        width={860}
        className="app-modal"
      >
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="Pengukuran wajib sebelum inbound"
          description="Selesaikan pengukuran sebelum barang diproses inbound. Hasil ukur otomatis diajukan ke Master Data untuk disetujui."
        />
        {measureDetail?.measurementRequest && (
          <Alert
            type={measureDetail.measurementRequest.status === 'rejected' ? 'error' : 'success'}
            showIcon
            style={{ marginBottom: 12 }}
            message={
              measurementRequestLabel(measureDetail.measurementRequest.status) ??
              'Status persetujuan Master Data'
            }
            description={
              measureDetail.measurementRequest.status === 'submitted'
                ? 'Reviewer Master Data akan menyetujui dimensi produk dari hasil pengukuran ini.'
                : undefined
            }
          />
        )}
        <Segmented
          block
          value={measureTab}
          onChange={(value) => setMeasureTab(value as 'photo' | 'manual')}
          options={[
            { label: 'Analisa foto', value: 'photo' },
            { label: 'Isi manual', value: 'manual' },
          ]}
          style={{ marginBottom: 12 }}
        />
        {measureTab === 'photo' && (
          <>
            {photoApplied && (
              <Alert
                type="success"
                showIcon
                style={{ marginBottom: 12 }}
                message="Hasil ukur diterapkan ke formulir."
                description="Periksa di tab Isi manual bila perlu, lalu klik Simpan pengukuran."
              />
            )}
            <PhotoMeasureAnalyzer
              key={measureDetail?.id ?? 'measure-photo'}
              photos={measureFieldPhotos}
              shape={measureShape}
              initialValues={{
                lengthMm: measureDetail?.measurement?.lengthMm ?? undefined,
                widthMm: measureDetail?.measurement?.widthMm ?? undefined,
                heightMm: measureDetail?.measurement?.heightMm ?? undefined,
                diameterMm: measureDetail?.measurement?.diameterMm ?? undefined,
              }}
              onShapeChange={(shape) => measureForm.setFieldValue('shape', shape)}
              onApply={(result) => {
                measureForm.setFieldsValue({
                  shape: result.shape,
                  lengthMm: result.lengthMm ?? undefined,
                  widthMm: result.widthMm ?? undefined,
                  heightMm: result.heightMm ?? undefined,
                  diameterMm: result.diameterMm ?? undefined,
                  cbmPerUnit: undefined,
                })
                setMeasureSource('web_photo')
                setPhotoApplied(true)
              }}
            />
          </>
        )}
        <Form
          form={measureForm}
          layout="vertical"
          initialValues={{ shape: 'box' }}
          style={{ display: measureTab === 'manual' ? undefined : 'none' }}
          onFinish={(values) => {
            if (!measureDetail) return
            const payload: Record<string, unknown> = {
              shape: values.shape,
              source: measureSource,
            }
            for (const key of [
              'lengthMm',
              'widthMm',
              'heightMm',
              'diameterMm',
              'cbmPerUnit',
            ] as const) {
              const value = values[key]
              if (typeof value === 'number' && Number.isFinite(value)) payload[key] = value
            }
            if (values.notes?.trim()) payload.notes = values.notes.trim()
            saveMeasurement.mutate({
              detailId: measureDetail.id,
              values: payload as MeasureFormValues,
            })
          }}
        >
          <Form.Item
            name="shape"
            label="Bentuk barang"
            rules={[{ required: true, message: 'Pilih bentuk barang.' }]}
          >
            <Select options={shapeOptions} />
          </Form.Item>
          {measureShape === 'box' || measureShape === 'irregular' ? (
            <>
              <Form.Item
                name="lengthMm"
                label="Panjang (mm)"
                rules={
                  measureShape === 'box' ? [{ required: true, message: 'Isi panjang (mm).' }] : []
                }
              >
                <InputNumber min={0.001} precision={3} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name="widthMm"
                label="Lebar (mm)"
                rules={
                  measureShape === 'box' ? [{ required: true, message: 'Isi lebar (mm).' }] : []
                }
              >
                <InputNumber min={0.001} precision={3} style={{ width: '100%' }} />
              </Form.Item>
              <Form.Item
                name="heightMm"
                label="Tinggi (mm)"
                rules={
                  measureShape === 'box' ? [{ required: true, message: 'Isi tinggi (mm).' }] : []
                }
              >
                <InputNumber min={0.001} precision={3} style={{ width: '100%' }} />
              </Form.Item>
            </>
          ) : null}
          {measureShape === 'cylinder' || measureShape === 'sphere' ? (
            <Form.Item
              name="diameterMm"
              label="Diameter (mm)"
              rules={[{ required: true, message: 'Isi diameter (mm).' }]}
            >
              <InputNumber min={0.001} precision={3} style={{ width: '100%' }} />
            </Form.Item>
          ) : null}
          {measureShape === 'cylinder' ? (
            <Form.Item
              name="heightMm"
              label="Tinggi (mm)"
              rules={[{ required: true, message: 'Isi tinggi (mm).' }]}
            >
              <InputNumber min={0.001} precision={3} style={{ width: '100%' }} />
            </Form.Item>
          ) : null}
          <Form.Item
            name="cbmPerUnit"
            label="Volume per unit (CBM, opsional)"
            extra="Isi hanya jika ingin mengganti hasil hitung otomatis dari dimensi."
          >
            <InputNumber min={0.000001} precision={6} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="notes" label="Catatan (opsional)">
            <Input.TextArea rows={2} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

PurchaseDetailPage.layout = [AppLayout]
