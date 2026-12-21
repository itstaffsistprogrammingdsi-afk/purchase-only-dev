import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Image, Progress, Skeleton, Tabs } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { ArrowLeft } from 'lucide-react'
import { router, usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import EmptyState from '~/components/empty_state'
import ErrorState from '~/components/error_state'
import StatCard from '~/components/stat_card'
import StatusTag from '~/components/status_tag'
import AuditTimeline, { type AuditEventRow } from '~/components/audit_timeline'
import { apiGet, formatCurrency, formatDateTime, formatQuantity } from '~/lib/api'
import { countryName } from '@shared/countries'

const fieldPhotoSideLabel: Record<string, string> = {
  top: 'Atas',
  bottom: 'Bawah',
  left: 'Kiri',
  right: 'Kanan',
  front: 'Depan',
  back: 'Belakang',
  documentation: 'Dokumentasi',
}

type DetailRow = {
  id: string
  product?: { id: string; code: string; name: string } | null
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
  const purchaseId = (page.props as unknown as { purchaseId?: string }).purchaseId ?? ''
  const detail = useQuery({
    queryKey: ['purchase-detail', purchaseId],
    queryFn: () => apiGet<PurchaseDetailBundle>(`/api/purchases/${purchaseId}`),
    enabled: Boolean(purchaseId),
  })

  const data = detail.data

  const detailColumns: ColumnsType<DetailRow> = useMemo(
    () => [
      {
        title: 'Produk',
        key: 'product',
        width: 240,
        render: (_, row) => (
          <div className="product-cell__text">
            <span className="product-cell__name">{row.product?.name ?? '—'}</span>
            <span className="product-cell__meta">{row.product?.code ?? '—'}</span>
          </div>
        ),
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
        title: 'Qty',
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
        title: 'Status',
        dataIndex: 'status',
        key: 'status',
        width: 150,
        render: (status: string) => <StatusTag status={status} />,
      },
    ],
    []
  )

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
      render: (_, row) => row.supplier?.name ?? '—',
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
      render: (_, row) => row.supplier?.name ?? '—',
    },
    {
      title: 'Total CBM',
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

  const title = data?.purchase.batchNumber
    ? `Purchase ${data.purchase.batchNumber}`
    : 'Detail purchase'

  return (
    <Page
      title={title}
      description="Pantau penerimaan, sisa, penyimpanan, marking code, dan riwayat audit untuk purchase ini."
      actions={
        <Button icon={<ArrowLeft size={16} />} onClick={() => router.visit('/purchase-batches')}>
          Kembali ke batch
        </Button>
      }
    >
      {detail.isError && (
        <ErrorState
          title="Detail purchase gagal dimuat"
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
              <span className="data-card__eyebrow">Purchase batch</span>
              <h2 className="purchase-identity__title">{data.purchase.batchNumber}</h2>
              <p className="muted">
                {data.purchase.purchaseType === 'import' ? 'Import' : 'Lokal'}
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
                <dt>Target CBM</dt>
                <dd className="tabular">{formatQuantity(data.purchase.targetCbm)}</dd>
              </div>
              <div>
                <dt>Total CBM</dt>
                <dd className="tabular">{formatQuantity(data.purchase.grandTotalCbm)}</dd>
              </div>
              <div>
                <dt>Detail</dt>
                <dd className="tabular">{data.monitoring.detailsTotal}</dd>
              </div>
              <div>
                <dt>Dibuat</dt>
                <dd>{data.purchase.createdAt ? formatDateTime(data.purchase.createdAt) : '—'}</dd>
              </div>
            </dl>
          </section>

          <div className="stats-grid monitoring-stats">
            <StatCard
              label="Dipesan"
              value={formatQuantity(data.monitoring.orderedQty)}
              hint={`${data.monitoring.detailsTotal} detail purchase`}
            />
            <StatCard
              label="Diterima"
              value={formatQuantity(data.monitoring.receivedQty)}
              hint={`${data.monitoring.receivedDetails} detail sudah menerima barang`}
              tone="success"
            />
            <StatCard
              label="Sisa"
              value={formatQuantity(data.monitoring.remainingQty)}
              hint={`${data.monitoring.pendingDetails} detail belum lengkap`}
              tone="warning"
            />
            <StatCard
              label="Tersimpan"
              value={formatQuantity(data.monitoring.storedQty)}
              hint={`${data.monitoring.fullyStoredDetails} detail tersimpan penuh`}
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

          <Tabs
            className="detail-tabs"
            items={[
              {
                key: 'details',
                label: `Detail (${data.details.length})`,
                children: (
                  <DataTable
                    rows={data.details}
                    columns={detailColumns}
                    rowKey="id"
                    emptyTitle="Belum ada detail purchase"
                    emptyDescription="Detail purchase dibuat setelah pembelian supplier difinalisasi."
                    mobileCard={(row) => (
                      <>
                        <div className="data-card__head">
                          <div className="data-card__identity">
                            <span className="data-card__eyebrow">Purchase detail</span>
                            <span className="data-card__title">{row.product?.name ?? '—'}</span>
                            <span className="data-card__subtitle">{row.product?.code ?? '—'}</span>
                          </div>
                          <StatusTag status={row.status} />
                        </div>
                        <div className="data-card__body">
                          <div className="data-card__row">
                            <span className="label">Tujuan</span>
                            <span className="value">
                              {row.targetWarehouse?.name ?? '—'} / {row.targetDivision?.name ?? '—'}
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
                    emptyTitle="Belum ada pembelian supplier"
                    emptyDescription="Pembelian supplier yang terhubung ke batch ini akan tampil di sini."
                    mobileCard={(row) => (
                      <>
                        <div className="data-card__head">
                          <div className="data-card__identity">
                            <span className="data-card__eyebrow">Pembelian supplier</span>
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
                label: `Marking code (${data.markingCodes.length})`,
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
                              <span className="data-card__eyebrow">Marking code</span>
                              <span className="data-card__title mono" style={{ fontSize: 13 }}>
                                {row.code}
                              </span>
                            </div>
                          </div>
                          <div className="data-card__body">
                            <div className="data-card__row">
                              <span className="label">Supplier</span>
                              <span className="value">{row.supplier?.name ?? '—'}</span>
                            </div>
                            <div className="data-card__row">
                              <span className="label">Total CBM</span>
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
                      title="Belum ada marking code"
                      description="Marking code untuk purchase ini belum dibuat."
                      action={
                        <Button onClick={() => router.visit('/marking-codes')}>
                          Buka halaman marking code
                        </Button>
                      }
                    />
                  ),
              },
              {
                key: 'field-photos',
                label: `Foto offline (${data.fieldPhotos.length})`,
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
                      title="Belum ada foto offline"
                      description="Foto item dari pembelian offline akan tampil di sini setelah finalisasi."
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
    </Page>
  )
}

PurchaseDetailPage.layout = [AppLayout]
