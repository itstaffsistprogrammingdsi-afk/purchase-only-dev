import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Skeleton } from 'antd'
import { Link } from '@adonisjs/inertia/react'
import { router, usePage } from '@inertiajs/react'
import {
  Boxes,
  ClipboardCheck,
  Database,
  Plus,
  ShoppingBasket,
  ShoppingCart,
  Sparkles,
} from 'lucide-react'
import Page from '~/components/page'
import StatCard from '~/components/stat_card'
import StatusTag from '~/components/status_tag'
import AppLayout from '~/layouts/app'
import { apiGet, formatCurrency, formatDateTime } from '~/lib/api'
import { canAccess } from '~/lib/navigation'

type PurchaseRequest = {
  id: string
  requestNumber: string
  status: string
  createdAt: string
  requester?: { username: string } | null
  items?: { id: string }[]
}

type PurchaseBatch = {
  id: string
  batchNumber: string
  purchaseType: string
  createdAt: string
}

type SupplierPurchase = {
  id: string
  internalNumber: string
  status: string
  currency: string
  totalAmount: string
  createdAt: string
  purchaseBatchId?: string | null
  batch?: { batchNumber: string } | null
  supplier?: { name: string } | null
}

type MasterRow = { id: string }
type SupplierRow = { id: string; name: string }

export default function Dashboard() {
  const page = usePage()
  const role = page.props.user?.role
  const hasRequests = canAccess(role, '/purchase-requests')
  const hasBatches = canAccess(role, '/purchase-batches')
  const hasPurchases = canAccess(role, '/supplier-purchases')
  const hasReconciliation = canAccess(role, '/reconciliation')
  const roleStatCount = [hasRequests, hasBatches, hasPurchases].filter(Boolean).length
  const showSupplierCard = roleStatCount < 3

  const requests = useQuery({
    queryKey: ['purchase-requests'],
    queryFn: () => apiGet<PurchaseRequest[]>('/api/purchase-requests'),
    enabled: hasRequests,
  })
  const batches = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<PurchaseBatch[]>('/api/purchase-batches'),
    enabled: hasBatches,
  })
  const purchases = useQuery({
    queryKey: ['supplier-purchases'],
    queryFn: () => apiGet<SupplierPurchase[]>('/api/supplier-purchases'),
    enabled: hasPurchases,
  })
  const products = useQuery({
    queryKey: ['master-data', 'products'],
    queryFn: () => apiGet<MasterRow[]>('/api/master/products'),
  })
  const suppliers = useQuery({
    queryKey: ['master-data', 'suppliers'],
    queryFn: () => apiGet<SupplierRow[]>('/api/master/suppliers'),
  })

  const requestRows = requests.data ?? []
  const purchaseRows = purchases.data ?? []
  const batchRows = batches.data ?? []
  const pendingRequests = requestRows.filter((row) => row.status === 'submitted')
  const draftPurchases = purchaseRows.filter((row) => row.status === 'draft')
  const finalizedPurchases = purchaseRows.filter((row) => row.status === 'finalized')
  const directPurchases = purchaseRows.filter((row) => !row.purchaseBatchId && !row.batch)
  const importBatches = batchRows.filter((row) => row.purchaseType === 'import')

  const recentRequests = [...requestRows]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4)
  const recentPurchases = [...purchaseRows]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)

  const loading =
    (hasRequests && requests.isLoading) ||
    (hasBatches && batches.isLoading) ||
    (hasPurchases && purchases.isLoading) ||
    products.isLoading ||
    suppliers.isLoading
  const dashboardError =
    [requests.error, batches.error, purchases.error, products.error, suppliers.error].find(
      Boolean
    ) ?? null
  const retryDashboard = () => {
    if (hasRequests) void requests.refetch()
    if (hasBatches) void batches.refetch()
    if (hasPurchases) void purchases.refetch()
    void products.refetch()
    void suppliers.refetch()
  }

  const today = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  const requestStatuses = ['draft', 'submitted', 'approved', 'rejected']
  const purchaseStatuses = ['draft', 'finalized']

  return (
    <Page
      title="Beranda"
      description={`Ringkasan pekerjaan pembelian hari ini, ${today}.`}
      actions={
        <div className="quick-actions">
          {hasPurchases && (
            <Button
              type="primary"
              icon={<ShoppingBasket size={16} />}
              onClick={() => router.visit('/supplier-purchases')}
            >
              Pembelian
            </Button>
          )}
          {hasRequests && (
            <Button
              type={hasPurchases ? 'default' : 'primary'}
              icon={<Plus size={16} />}
              onClick={() => router.visit('/purchase-requests')}
            >
              Permintaan pembelian
            </Button>
          )}
          {hasBatches && (
            <Button icon={<Boxes size={16} />} onClick={() => router.visit('/purchase-batches')}>
              Batch pengiriman
            </Button>
          )}
          {!hasPurchases && !hasRequests && !hasBatches && hasReconciliation && (
            <Button
              type="primary"
              icon={<Sparkles size={16} />}
              onClick={() => router.visit('/reconciliation')}
            >
              Rekonsiliasi
            </Button>
          )}
        </div>
      }
    >
      {dashboardError && (
        <Alert
          type="error"
          showIcon
          message="Sebagian data dashboard gagal dimuat"
          description={
            dashboardError instanceof Error
              ? dashboardError.message
              : 'Periksa koneksi lalu coba lagi.'
          }
          action={
            <Button size="small" onClick={retryDashboard}>
              Coba lagi
            </Button>
          }
          style={{ marginBottom: 16 }}
        />
      )}

      <div className="stats-grid" aria-busy={loading}>
        {hasRequests && (
          <StatCard
            label="Permintaan pembelian"
            value={requests.isLoading ? <Skeleton.Input active size="small" /> : requestRows.length}
            hint={
              requests.isLoading ? 'Memuat data' : `${pendingRequests.length} menunggu persetujuan`
            }
            icon={<ShoppingCart size={18} />}
            href="/purchase-requests"
            tone={pendingRequests.length > 0 ? 'warning' : 'neutral'}
          />
        )}

        {hasBatches && (
          <StatCard
            label="Batch pengiriman"
            value={batches.isLoading ? <Skeleton.Input active size="small" /> : batchRows.length}
            hint={
              batches.isLoading
                ? 'Memuat data'
                : `${importBatches.length} impor · ${batchRows.length - importBatches.length} lokal · opsional`
            }
            icon={<Boxes size={18} />}
            href="/purchase-batches"
          />
        )}

        {hasPurchases && (
          <StatCard
            label="Pembelian"
            value={
              purchases.isLoading ? <Skeleton.Input active size="small" /> : purchaseRows.length
            }
            hint={
              purchases.isLoading
                ? 'Memuat data'
                : `${draftPurchases.length} belum selesai · ${finalizedPurchases.length} selesai · ${directPurchases.length} langsung`
            }
            icon={<ShoppingBasket size={18} />}
            href="/supplier-purchases"
            tone={draftPurchases.length > 0 ? 'warning' : 'neutral'}
          />
        )}

        <StatCard
          label="Produk master"
          value={
            products.isLoading ? (
              <Skeleton.Input active size="small" />
            ) : (
              (products.data?.length ?? 0)
            )
          }
          hint="Produk aktif di data master"
          icon={<Database size={18} />}
          href="/master-data"
        />

        {showSupplierCard && (
          <StatCard
            label="Supplier"
            value={
              suppliers.isLoading ? (
                <Skeleton.Input active size="small" />
              ) : (
                (suppliers.data?.length ?? 0)
              )
            }
            hint={
              suppliers.isLoading
                ? 'Memuat supplier'
                : `${suppliers.data?.length ?? 0} supplier terdaftar`
            }
            icon={<Database size={18} />}
            href="/master-data"
          />
        )}
      </div>

      <div className="dashboard-grid">
        <section className="panel-card" aria-labelledby="attention-title">
          <div className="section-heading">
            <h2 id="attention-title">Perlu perhatian</h2>
          </div>

          {loading ? (
            <Skeleton active paragraph={{ rows: 4 }} />
          ) : (
            <div className="list-rows">
              {pendingRequests.slice(0, 3).map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="list-row__main">
                    <span className="list-row__title">{row.requestNumber}</span>
                    <span className="list-row__meta">
                      {row.requester?.username ?? 'Pemohon'} · {row.items?.length ?? 0} item ·{' '}
                      {formatDateTime(row.createdAt)}
                    </span>
                  </div>
                  <div className="list-row__side">
                    <StatusTag status={row.status} />
                    <Link href="/purchase-requests" className="list-row__link muted">
                      Tinjau
                    </Link>
                  </div>
                </div>
              ))}

              {draftPurchases.slice(0, 3).map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="list-row__main">
                    <span className="list-row__title">{row.internalNumber}</span>
                    <span className="list-row__meta">
                      {row.supplier?.name ?? 'Supplier'} ·{' '}
                      {formatCurrency(row.totalAmount, row.currency)}
                    </span>
                  </div>
                  <div className="list-row__side">
                    <StatusTag status={row.status} />
                    <Link href="/supplier-purchases" className="list-row__link muted">
                      Lanjutkan
                    </Link>
                  </div>
                </div>
              ))}

              {pendingRequests.length === 0 && draftPurchases.length === 0 && (
                <div className="form-static-note">
                  <ClipboardCheck size={16} />
                  <span>
                    <strong>Tidak ada yang menunggu.</strong> Semua permintaan dan pembelian sudah
                    diproses.
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="panel-card" aria-labelledby="status-title">
          <div className="section-heading">
            <h2 id="status-title">Status ringkas</h2>
          </div>

          {loading ? (
            <Skeleton active paragraph={{ rows: 4 }} />
          ) : hasRequests ? (
            <div className="progress-list">
              {requestStatuses.map((status) => {
                const count = requestRows.filter((row) => row.status === status).length
                const percent = requestRows.length ? (count / requestRows.length) * 100 : 0
                return (
                  <div className="progress-list__row" key={status}>
                    <div className="progress-list__meta">
                      <span>{statusLabel(status)}</span>
                      <span className="tabular">{count}</span>
                    </div>
                    <div className="progress-list__bar">
                      <div className="progress-list__fill" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : hasPurchases ? (
            <div className="progress-list">
              {purchaseStatuses.map((status) => {
                const count = purchaseRows.filter((row) => row.status === status).length
                const percent = purchaseRows.length ? (count / purchaseRows.length) * 100 : 0
                return (
                  <div className="progress-list__row" key={status}>
                    <div className="progress-list__meta">
                      <span>{statusLabel(status)}</span>
                      <span className="tabular">{count}</span>
                    </div>
                    <div className="progress-list__bar">
                      <div className="progress-list__fill" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="form-static-note">
              <ClipboardCheck size={16} />
              <span>Belum ada ringkasan status untuk peran ini.</span>
            </div>
          )}
        </section>
      </div>

      <section className="panel-card" aria-labelledby="recent-title" style={{ marginTop: 16 }}>
        <div className="section-heading">
          <h2 id="recent-title">
            {hasPurchases
              ? 'Pembelian terbaru'
              : hasRequests
                ? 'Permintaan pembelian terbaru'
                : 'Aktivitas terbaru'}
          </h2>
          {hasPurchases && <Link href="/supplier-purchases">Lihat semua</Link>}
        </div>

        {hasPurchases ? (
          purchases.isLoading ? (
            <Skeleton active paragraph={{ rows: 5 }} />
          ) : recentPurchases.length > 0 ? (
            <div className="list-rows">
              {recentPurchases.map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="list-row__main">
                    <span className="list-row__title">{row.internalNumber}</span>
                    <span className="list-row__meta">
                      {row.supplier?.name ?? 'Supplier'} ·{' '}
                      {row.batch?.batchNumber ? `Batch ${row.batch.batchNumber}` : 'Langsung'} ·{' '}
                      {formatDateTime(row.createdAt)}
                    </span>
                  </div>
                  <div className="list-row__side">
                    <StatusTag status={row.status} />
                    <span className="list-row__amount">
                      {formatCurrency(row.totalAmount, row.currency)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="form-static-note">
              <ShoppingBasket size={16} />
              <span>Belum ada pembelian supplier.</span>
            </div>
          )
        ) : recentRequests.length > 0 ? (
          <div className="list-rows">
            {recentRequests.map((row) => (
              <div className="list-row" key={row.id}>
                <div className="list-row__main">
                  <span className="list-row__title">{row.requestNumber}</span>
                  <span className="list-row__meta">
                    {row.requester?.username ?? 'Pemohon'} · {formatDateTime(row.createdAt)}
                  </span>
                </div>
                <div className="list-row__side">
                  <StatusTag status={row.status} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="form-static-note">
            <ShoppingCart size={16} />
            <span>
              {hasRequests
                ? 'Belum ada permintaan pembelian.'
                : 'Belum ada aktivitas untuk peran ini.'}
            </span>
          </div>
        )}
      </section>
    </Page>
  )
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    draft: 'Belum selesai',
    submitted: 'Diajukan',
    approved: 'Disetujui',
    rejected: 'Ditolak',
    finalized: 'Selesai',
  }
  return labels[status] ?? status
}

Dashboard.layout = [AppLayout]
