import { useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ColumnsType } from 'antd/es/table'
import { formatNumber } from '@shared/format'
import DataTable from '~/components/data_table'
import StatusTag from '~/components/status_tag'
import { apiGet } from '~/lib/api'

type Row = Record<string, unknown> & { id: string }

function useCatalog(path: string) {
  return useQuery({
    queryKey: ['master-data', path],
    queryFn: () => apiGet<Row[]>(`/api/master/${path}`),
  })
}

function text(value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function number(value: unknown, maximumFractionDigits = 0) {
  if (value === null || value === undefined || value === '') return '—'
  return formatNumber(Number(value), maximumFractionDigits)
}

function percent(value: unknown) {
  if (value === null || value === undefined || value === '') return '—'
  return `${formatNumber(Number(value), 2)}%`
}

function labeledPair(name: unknown, code: unknown) {
  if (!name && !code) return '—'
  return code ? `${text(name)} (${String(code)})` : text(name)
}

function itemReference(row: Row) {
  if (row.template_ref_name) return `Template: ${String(row.template_ref_name)}`
  if (row.parent_name) return `Induk: ${labeledPair(row.parent_name, row.parent_code)}`
  return '—'
}

function CatalogTable({
  path,
  search,
  columns,
  mobileCard,
  emptyTitle,
  emptyDescription,
  pageSize = 10,
  scrollX,
}: {
  path: string
  search: string
  columns: ColumnsType<Row>
  mobileCard: (row: Row) => ReactNode
  emptyTitle: string
  emptyDescription: string
  pageSize?: number
  scrollX?: number
}) {
  const catalog = useCatalog(path)

  const filtered = useMemo(() => {
    const rows = catalog.data ?? []
    if (!search.trim()) return rows
    const needle = search.toLowerCase()

    return rows.filter((row) =>
      Object.values(row).some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [catalog.data, search])

  return (
    <DataTable
      rows={filtered}
      columns={columns}
      rowKey="id"
      loading={catalog.isLoading}
      error={catalog.error as Error | null}
      onRetry={() => catalog.refetch()}
      isFiltered={Boolean(search.trim())}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      pageSize={pageSize}
      scrollX={scrollX}
      mobileCard={mobileCard}
    />
  )
}

export function LocationsPanel({ search }: { search: string }) {
  const columns: ColumnsType<Row> = [
    { title: 'Nama lokasi', dataIndex: 'name', key: 'name', width: 260, render: text },
    {
      title: 'Tipe',
      dataIndex: 'type',
      key: 'type',
      width: 180,
      render: (value) => <StatusTag status={String(value ?? '')} />,
    },
    { title: 'Alamat', dataIndex: 'address', key: 'address', render: text },
    {
      title: 'Urutan',
      dataIndex: 'sort_order',
      key: 'sort_order',
      width: 90,
      align: 'right',
      render: (value) => number(value),
    },
  ]

  return (
    <CatalogTable
      path="locations"
      search={search}
      columns={columns}
      emptyTitle="Belum ada lokasi"
      emptyDescription="Lokasi dipakai sebagai titik pergerakan pembelian dan penyimpanan gudang."
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Lokasi</span>
              <span className="data-card__title">{text(row.name)}</span>
            </div>
            <StatusTag status={String(row.type ?? '')} />
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Alamat</span>
              <span className="value">{text(row.address)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Urutan</span>
              <span className="value">{number(row.sort_order)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}

export function PersonsPanel({ search }: { search: string }) {
  const columns: ColumnsType<Row> = [
    { title: 'Nama person', dataIndex: 'name', key: 'name', width: 260, render: text },
    {
      title: 'Kategori',
      dataIndex: 'category',
      key: 'category',
      width: 160,
      render: (value) => <StatusTag status={String(value ?? '')} />,
    },
    { title: 'Deskripsi', dataIndex: 'description', key: 'description', render: text },
  ]

  return (
    <CatalogTable
      path="persons"
      search={search}
      columns={columns}
      emptyTitle="Belum ada person"
      emptyDescription="Person mencatat forwarder dan PIC barang yang dipakai pada pembelian."
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Person</span>
              <span className="data-card__title">{text(row.name)}</span>
            </div>
            <StatusTag status={String(row.category ?? '')} />
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Deskripsi</span>
              <span className="value">{text(row.description)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}

export function SupplierContactsPanel({ search }: { search: string }) {
  const columns: ColumnsType<Row> = [
    { title: 'Nama kontak', dataIndex: 'name', key: 'name', width: 220, render: text },
    {
      title: 'Supplier',
      dataIndex: 'supplier_name',
      key: 'supplier_name',
      width: 240,
      render: text,
    },
    { title: 'Telepon', dataIndex: 'phone', key: 'phone', width: 170, render: text },
    { title: 'Deskripsi', dataIndex: 'description', key: 'description', render: text },
  ]

  return (
    <CatalogTable
      path="supplier-contacts"
      search={search}
      columns={columns}
      emptyTitle="Belum ada kontak supplier"
      emptyDescription="Kontak supplier menampilkan PIC dan nomor telepon yang terdaftar."
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Kontak supplier</span>
              <span className="data-card__title">{text(row.name)}</span>
              <span className="data-card__subtitle">{text(row.phone)}</span>
            </div>
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Supplier</span>
              <span className="value">{text(row.supplier_name)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Deskripsi</span>
              <span className="value">{text(row.description)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}

export function CalculationTemplatesPanel({ search }: { search: string }) {
  const columns: ColumnsType<Row> = [
    { title: 'Nama template', dataIndex: 'name', key: 'name', width: 260, render: text },
    { title: 'Tipe', dataIndex: 'type', key: 'type', width: 140, render: text },
    {
      title: 'Versi',
      dataIndex: 'version',
      key: 'version',
      width: 80,
      align: 'right',
      render: (value) => number(value),
    },
    {
      title: 'Status',
      dataIndex: 'is_active',
      key: 'is_active',
      width: 120,
      render: (value) => <StatusTag status={value === false ? 'inactive' : 'active'} />,
    },
    { title: 'Deskripsi', dataIndex: 'description', key: 'description', render: text },
  ]

  return (
    <CatalogTable
      path="calculation-templates"
      search={search}
      columns={columns}
      emptyTitle="Belum ada template kalkulasi"
      emptyDescription="Template kalkulasi HPP dikelola oleh pemilik master data existing."
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Template kalkulasi</span>
              <span className="data-card__title">{text(row.name)}</span>
              <span className="data-card__subtitle">Versi {number(row.version)}</span>
            </div>
            <StatusTag status={row.is_active === false ? 'inactive' : 'active'} />
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Tipe</span>
              <span className="value">{text(row.type)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Deskripsi</span>
              <span className="value">{text(row.description)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}

export function CalculationItemsPanel({ search }: { search: string }) {
  const columns: ColumnsType<Row> = [
    {
      title: 'Template',
      dataIndex: 'template_name',
      key: 'template_name',
      width: 150,
      render: text,
    },
    {
      title: 'Urutan',
      dataIndex: 'order_index',
      key: 'order_index',
      width: 80,
      align: 'right',
      render: (value) => number(value),
    },
    { title: 'Kode', dataIndex: 'code', key: 'code', width: 100, render: text },
    { title: 'Nama item', dataIndex: 'name', key: 'name', width: 190, render: text },
    {
      title: 'Tipe',
      dataIndex: 'calc_type',
      key: 'calc_type',
      width: 170,
      render: (value) => <StatusTag status={String(value ?? '')} />,
    },
    {
      title: 'Operator',
      dataIndex: 'operator',
      key: 'operator',
      width: 90,
      align: 'center',
      render: text,
    },
    {
      title: 'Nilai tetap',
      dataIndex: 'fixed_value',
      key: 'fixed_value',
      width: 130,
      align: 'right',
      render: (value) => number(value, 8),
    },
    {
      title: 'Persentase',
      dataIndex: 'percentage_value',
      key: 'percentage_value',
      width: 110,
      align: 'right',
      render: percent,
    },
    { title: 'Referensi', key: 'reference', width: 200, render: (_, row) => itemReference(row) },
    {
      title: 'Hasil akhir',
      dataIndex: 'is_result',
      key: 'is_result',
      width: 100,
      align: 'center',
      render: (value) => (value ? 'Ya' : '—'),
    },
    { title: 'Deskripsi', dataIndex: 'description', key: 'description', render: text },
  ]

  return (
    <CatalogTable
      path="calculation-items"
      search={search}
      columns={columns}
      emptyTitle="Belum ada item kalkulasi"
      emptyDescription="Item kalkulasi menyusun rumus HPP di dalam setiap template."
      pageSize={15}
      scrollX={1460}
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Item kalkulasi</span>
              <span className="data-card__title">{text(row.name)}</span>
              <span className="data-card__subtitle">
                {text(row.code)} · {text(row.template_name)}
              </span>
            </div>
            <StatusTag status={String(row.calc_type ?? '')} />
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Urutan</span>
              <span className="value">{number(row.order_index)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Operator</span>
              <span className="value">{text(row.operator)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Nilai tetap</span>
              <span className="value">{number(row.fixed_value, 8)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Persentase</span>
              <span className="value">{percent(row.percentage_value)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Referensi</span>
              <span className="value">{itemReference(row)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Hasil akhir</span>
              <span className="value">{row.is_result ? 'Ya' : '—'}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Deskripsi</span>
              <span className="value">{text(row.description)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}

export function CalculationOperandsPanel({ search }: { search: string }) {
  const reference = (row: Row) =>
    row.operand_type === 'item' ? labeledPair(row.operand_ref_name, row.operand_ref_code) : '—'

  const columns: ColumnsType<Row> = [
    {
      title: 'Template',
      dataIndex: 'template_name',
      key: 'template_name',
      width: 150,
      render: text,
    },
    {
      title: 'Item kalkulasi',
      key: 'item',
      width: 230,
      render: (_, row) => labeledPair(row.item_name, row.item_code),
    },
    {
      title: 'Posisi',
      dataIndex: 'position',
      key: 'position',
      width: 80,
      align: 'right',
      render: (value) => number(value),
    },
    {
      title: 'Tipe',
      dataIndex: 'operand_type',
      key: 'operand_type',
      width: 140,
      render: (value) => <StatusTag status={String(value ?? '')} />,
    },
    { title: 'Referensi item', key: 'reference', width: 230, render: (_, row) => reference(row) },
    {
      title: 'Nilai tetap',
      dataIndex: 'fixed_value',
      key: 'fixed_value',
      width: 130,
      align: 'right',
      render: (value) => number(value, 8),
    },
    {
      title: 'Persentase',
      dataIndex: 'percentage_value',
      key: 'percentage_value',
      width: 110,
      align: 'right',
      render: percent,
    },
  ]

  return (
    <CatalogTable
      path="calculation-operands"
      search={search}
      columns={columns}
      emptyTitle="Belum ada operand kalkulasi"
      emptyDescription="Operand kalkulasi menghubungkan item dengan nilai atau item lainnya."
      pageSize={15}
      scrollX={1110}
      mobileCard={(row) => (
        <>
          <div className="data-card__head">
            <div className="data-card__identity">
              <span className="data-card__eyebrow">Operand kalkulasi</span>
              <span className="data-card__title">{text(row.item_name)}</span>
              <span className="data-card__subtitle">
                {text(row.item_code)} · {text(row.template_name)}
              </span>
            </div>
            <StatusTag status={String(row.operand_type ?? '')} />
          </div>
          <div className="data-card__body">
            <div className="data-card__row">
              <span className="label">Posisi</span>
              <span className="value">{number(row.position)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Referensi item</span>
              <span className="value">{reference(row)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Nilai tetap</span>
              <span className="value">{number(row.fixed_value, 8)}</span>
            </div>
            <div className="data-card__row">
              <span className="label">Persentase</span>
              <span className="value">{percent(row.percentage_value)}</span>
            </div>
          </div>
        </>
      )}
    />
  )
}
