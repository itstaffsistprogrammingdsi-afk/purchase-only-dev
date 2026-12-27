import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Input, Select, Space, Steps, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Boxes, MapPin, MapPinPlus, Package, Wallet } from 'lucide-react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import StatCard from '~/components/stat_card'
import MovementDrawer, {
  type TrackingDetail,
  type TrackingLocation,
  type TrackingMovement,
} from '~/components/purchase_tracking/movement_drawer'
import { apiGet, formatCurrency, formatDate, formatQuantity } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'

type TrackingRow = TrackingDetail & {
  qty: number
  supplier: { id: string; name: string } | null
  movements: TrackingMovement[]
  latestLocation: TrackingLocation | null
  nominalIdr: number
}

type TrackingResponse = {
  data: TrackingRow[]
  meta: { total: number; page: number; perPage: number; lastPage: number }
  summary: {
    totalProducts: number
    totalQuantity: number
    totalNominal: number
    totalLocations: number
  }
  locations: TrackingLocation[]
}

type DrawerState = {
  detail: TrackingRow
  movement: TrackingMovement | null
}

function movementLabel(row: TrackingRow) {
  return row.purchase?.purchaseNumber
    ? `${row.purchase.purchaseNumber}/${row.code ?? '-'}`
    : (row.code ?? 'Detail pembelian')
}

export default function PurchaseTrackingPage() {
  const [search, setSearch] = useState('')
  const [batch, setBatch] = useState('')
  const [locationId, setLocationId] = useState<string | undefined>()
  const [drawer, setDrawer] = useState<DrawerState | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const tracking = useQuery({
    queryKey: ['purchase-tracking', debouncedSearch, batch, locationId],
    queryFn: () => {
      const params = new URLSearchParams()
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim())
      if (batch.trim()) params.set('batch', batch.trim())
      if (locationId) params.set('locationId', locationId)
      const suffix = params.toString()
      return apiGet<TrackingResponse>(`/api/purchase-tracking${suffix ? `?${suffix}` : ''}`)
    },
  })

  const rows = tracking.data?.data ?? []
  const locations = tracking.data?.locations ?? []
  const summary = tracking.data?.summary ?? {
    totalProducts: 0,
    totalQuantity: 0,
    totalNominal: 0,
    totalLocations: 0,
  }

  const activeFilters = (batch.trim() ? 1 : 0) + (locationId ? 1 : 0)

  const columns: ColumnsType<TrackingRow> = useMemo(
    () => [
      {
        title: 'Pembelian',
        width: 170,
        render: (_, row) => (
          <div className="product-cell__text">
            <span className="product-cell__name">{movementLabel(row)}</span>
            <span className="product-cell__meta">Batch: {row.purchase?.batchNumber ?? '-'}</span>
          </div>
        ),
      },
      {
        title: 'Barang',
        width: 220,
        render: (_, row) => (
          <div className="product-cell__text">
            <span className="product-cell__name">{row.product?.name ?? '-'}</span>
            <span className="product-cell__meta">
              {row.product?.code ?? '-'}
              {row.product?.unit?.name ? ` · ${row.product.unit.name}` : ''}
            </span>
          </div>
        ),
      },
      {
        title: 'Qty',
        dataIndex: 'qty',
        align: 'right',
        width: 60,
        render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
      },
      {
        title: 'Lokasi Terakhir',
        width: 160,
        render: (_, row) => {
          if (!row.latestLocation) return <Tag>Belum ada lokasi</Tag>
          const latest = row.movements[row.movements.length - 1]
          return (
            <Space orientation="vertical" size={2}>
              <Tag color="blue" icon={<MapPin size={13} />}>
                {row.latestLocation.name}
              </Tag>
              <span className="muted tabular" style={{ fontSize: 12 }}>
                {latest?.date ? formatDate(latest.date) : '-'}
              </span>
            </Space>
          )
        },
      },
      {
        title: 'Nilai (IDR)',
        dataIndex: 'nominalIdr',
        align: 'right',
        width: 130,
        render: (value: number) => <span className="tabular">{formatCurrency(value)}</span>,
      },
      {
        title: 'Riwayat Pergerakan',
        width: 320,
        render: (_, row) => {
          if (row.movements.length === 0) {
            return <span className="muted">Belum ada pergerakan</span>
          }

          return (
            <div className="tracking-steps">
              <Steps
                type="inline"
                size="small"
                current={row.movements.length}
                items={row.movements.map((movement) => ({
                  title: movement.location?.name ?? 'Lokasi',
                  content: movement.date ? formatDate(movement.date) : undefined,
                }))}
                onChange={(index) => {
                  const movement = row.movements[index]
                  if (movement) setDrawer({ detail: row, movement })
                }}
              />
            </div>
          )
        },
      },
      {
        title: 'Aksi',
        width: 56,
        align: 'right',
        render: (_, row) => (
          <Button
            aria-label={`Tambah pergerakan ${row.product?.name ?? 'barang'}`}
            title="Tambah pergerakan"
            icon={<MapPinPlus size={17} />}
            onClick={() => setDrawer({ detail: row, movement: null })}
          />
        ),
      },
    ],
    []
  )

  return (
    <Page
      title="Pelacakan Barang"
      description="Lihat lokasi terakhir dan riwayat perpindahan barang dari setiap pembelian."
    >
      <div className="stats-grid" aria-busy={tracking.isLoading}>
        <StatCard
          label="Lokasi Terisi"
          value={summary.totalLocations}
          hint="Lokasi terakhir yang berbeda"
          icon={<MapPin size={18} />}
        />
        <StatCard
          label="Jenis Barang"
          value={summary.totalProducts}
          hint="Produk pada hasil filter"
          icon={<Boxes size={18} />}
        />
        <StatCard
          label="Total Barang"
          value={formatQuantity(summary.totalQuantity)}
          hint="Jumlah qty pada hasil filter"
          icon={<Package size={18} />}
        />
        <StatCard
          label="Total Nominal"
          value={formatCurrency(summary.totalNominal)}
          hint="Estimasi nilai dalam IDR"
          icon={<Wallet size={18} />}
          tone="accent"
        />
      </div>

      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama produk"
        activeCount={activeFilters}
        onReset={() => {
          setBatch('')
          setLocationId(undefined)
        }}
        filters={
          <Space wrap size={8}>
            <Input
              allowClear
              value={batch}
              onChange={(event) => setBatch(event.target.value)}
              placeholder="Filter batch"
              aria-label="Filter batch"
              style={{ width: 160 }}
            />
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              value={locationId}
              onChange={setLocationId}
              placeholder="Lokasi terakhir"
              aria-label="Filter lokasi terakhir"
              options={locations.map((location) => ({
                value: location.id,
                label: location.name,
              }))}
              style={{ width: 220 }}
            />
          </Space>
        }
        actions={
          <span className="muted" style={{ fontSize: 13 }}>
            {rows.length} barang
          </span>
        }
      />

      <DataTable
        rows={rows}
        columns={columns}
        rowKey="id"
        loading={tracking.isLoading}
        error={tracking.error as Error | null}
        onRetry={() => tracking.refetch()}
        isFiltered={Boolean(search.trim() || batch.trim() || locationId)}
        emptyTitle="Belum ada data pelacakan"
        emptyDescription="Data pelacakan muncul setelah rincian pembelian tercatat."
        pageSize={10}
        scrollX={1116}
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Pelacakan barang</span>
                <span className="data-card__title">{row.product?.name ?? movementLabel(row)}</span>
                <span className="data-card__subtitle">{movementLabel(row)}</span>
              </div>
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Barang</span>
                <span className="value">{row.product?.name ?? '-'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Jumlah</span>
                <span className="value tabular">{formatQuantity(row.qty)}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Lokasi terakhir</span>
                <span className="value">{row.latestLocation?.name ?? 'Belum ada lokasi'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Nilai</span>
                <span className="value tabular">{formatCurrency(row.nominalIdr)}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Pergerakan</span>
                <span className="value">{row.movements.length} riwayat</span>
              </div>
            </div>
            <div className="data-card__actions">
              <Space wrap>
                <Button
                  icon={<MapPinPlus size={15} />}
                  onClick={() => setDrawer({ detail: row, movement: null })}
                >
                  Tambah pergerakan
                </Button>
                {row.movements.length > 0 && (
                  <Button
                    onClick={() =>
                      setDrawer({
                        detail: row,
                        movement: row.movements[row.movements.length - 1],
                      })
                    }
                  >
                    Ubah terakhir
                  </Button>
                )}
              </Space>
            </div>
          </>
        )}
      />

      <MovementDrawer
        key={drawer ? `${drawer.detail.id}:${drawer.movement?.id ?? 'new'}` : 'closed'}
        open={Boolean(drawer)}
        detail={drawer?.detail ?? null}
        movement={drawer?.movement ?? null}
        locations={locations}
        onClose={() => setDrawer(null)}
        onSaved={() => tracking.refetch()}
      />
    </Page>
  )
}

PurchaseTrackingPage.layout = [AppLayout]
