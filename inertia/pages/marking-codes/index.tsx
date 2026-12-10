import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Drawer } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import { apiGet, formatDateTime, formatQuantity } from '~/lib/api'
import { useDebouncedValue, useMediaQuery } from '~/lib/hooks'

type MarkingCodeDetail = {
  id: string
  lineNo: number
  qty: number | null
  totalCbm: string | null
  product?: { name: string; code: string } | null
}

type MarkingCodeRow = {
  id: string
  code: string
  purchaseBatch: string | null
  prefix: string
  shipmentMethod: string
  supplierCode: string
  runningNumber: number
  totalCbm: string | null
  cartonQty: number | null
  downloadCount: number | null
  createdAt: string
  supplier?: { name: string } | null
  details: MarkingCodeDetail[]
}

export default function MarkingCodesPage() {
  const mobile = useMediaQuery('(max-width: 1023px)')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<MarkingCodeRow | null>(null)
  const debouncedSearch = useDebouncedValue(search)

  const markingCodes = useQuery({
    queryKey: ['marking-codes'],
    queryFn: () => apiGet<MarkingCodeRow[]>('/api/marking-codes?limit=250'),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    const rows = markingCodes.data ?? []
    if (!needle) return rows
    return rows.filter((row) =>
      [row.code, row.purchaseBatch, row.supplier?.name, row.supplierCode]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    )
  }, [markingCodes.data, debouncedSearch])

  const columns: ColumnsType<MarkingCodeRow> = [
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      width: 380,
      render: (value: string) => (
        <span className="mono" style={{ fontSize: 12 }}>
          {value}
        </span>
      ),
    },
    {
      title: 'Batch',
      dataIndex: 'purchaseBatch',
      key: 'purchaseBatch',
      width: 190,
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Supplier',
      key: 'supplier',
      width: 170,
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
    {
      title: 'Aksi',
      key: 'actions',
      width: 90,
      align: 'right',
      render: (_, row) => (
        <Button size="small" onClick={() => setSelected(row)}>
          Detail
        </Button>
      ),
    },
  ]

  return (
    <Page
      title="Marking code"
      description="Daftar kode penandaan yang sudah dibuat untuk purchase dan batch keberangkatan."
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari kode, batch, atau supplier"
        activeCount={search ? 1 : 0}
        onReset={() => setSearch('')}
        actions={
          <span className="muted" style={{ fontSize: 13 }}>
            {filtered.length} kode
          </span>
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={markingCodes.isLoading}
        error={markingCodes.error as Error | null}
        onRetry={() => markingCodes.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada marking code"
        emptyDescription="Marking code dibuat dari alur purchase yang sudah memiliki detail."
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
                <span className="label">Batch</span>
                <span className="value">{row.purchaseBatch ?? '—'}</span>
              </div>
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
            <div className="data-card__actions">
              <Button onClick={() => setSelected(row)}>Lihat detail</Button>
            </div>
          </>
        )}
      />

      <Drawer
        title={selected?.code ?? 'Detail marking code'}
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size={mobile ? '100%' : 680}
        destroyOnHidden
        className="app-drawer"
      >
        {selected && (
          <>
            <div className="drawer-summary">
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Batch</span>
                <span className="drawer-summary__value">{selected.purchaseBatch ?? '—'}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Supplier</span>
                <span className="drawer-summary__value">{selected.supplier?.name ?? '—'}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Total CBM</span>
                <span className="drawer-summary__value drawer-summary__value--amount">
                  {formatQuantity(selected.totalCbm)}
                </span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Karton</span>
                <span className="drawer-summary__value">{formatQuantity(selected.cartonQty)}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Metode kirim</span>
                <span className="drawer-summary__value">{selected.shipmentMethod}</span>
              </div>
              <div className="drawer-summary__item">
                <span className="drawer-summary__label">Kode supplier</span>
                <span className="drawer-summary__value">{selected.supplierCode}</span>
              </div>
            </div>

            <section className="drawer-section">
              <div className="drawer-section__heading">
                <h3>Baris marking code</h3>
                <span className="muted tabular">{selected.details.length} baris</span>
              </div>
              <div className="item-list">
                {selected.details.map((detail) => (
                  <div className="item-row" key={detail.id}>
                    <div className="item-row__main">
                      <span className="item-row__title">
                        {detail.product?.name ?? `Baris ${detail.lineNo}`}
                      </span>
                      <span className="item-row__meta">
                        {detail.product?.code ?? '—'} · baris {detail.lineNo} · qty{' '}
                        {formatQuantity(detail.qty)}
                      </span>
                    </div>
                    <span className="item-row__amount">{formatQuantity(detail.totalCbm)} CBM</span>
                  </div>
                ))}
                {selected.details.length === 0 && (
                  <p className="muted">Belum ada baris detail untuk marking code ini.</p>
                )}
              </div>
            </section>
          </>
        )}
      </Drawer>
    </Page>
  )
}

MarkingCodesPage.layout = [AppLayout]
