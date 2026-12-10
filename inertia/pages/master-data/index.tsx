import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Input, Table, Tabs, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import MasterDataRequestPanel from '~/components/master_data_request_panel'
import { apiGet } from '~/lib/api'

type Row = Record<string, unknown> & { id: string }

function useMaster(path: string) {
  return useQuery({
    queryKey: ['master-data', path],
    queryFn: () => apiGet<Row[]>(`/api/master/${path}`),
  })
}

function MasterTable({
  rows,
  columns,
  loading,
  error,
  search,
}: {
  rows: Row[]
  columns: ColumnsType<Row>
  loading: boolean
  error: Error | null
  search: string
}) {
  const filtered = useMemo(() => {
    if (!search.trim()) return rows
    const needle = search.toLowerCase()
    return rows.filter((row) =>
      Object.values(row).some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [rows, search])

  if (error) {
    return <Alert type="error" showIcon message={error.message} />
  }

  return (
    <Table
      rowKey="id"
      size="small"
      loading={loading}
      dataSource={filtered}
      columns={columns}
      pagination={{ pageSize: 15, hideOnSinglePage: true }}
      locale={{ emptyText: 'Tidak ada data master.' }}
    />
  )
}

export default function MasterDataPage() {
  const [search, setSearch] = useState('')
  const products = useMaster('products')
  const suppliers = useMaster('suppliers')
  const warehouses = useMaster('warehouses')
  const divisions = useMaster('divisions')
  const categories = useMaster('categories')
  const types = useMaster('types')
  const units = useMaster('units')

  const categoryName = (id: unknown) => categories.data?.find((row) => row.id === id)?.name ?? '-'
  const unitName = (id: unknown) => units.data?.find((row) => row.id === id)?.name ?? '-'

  const productColumns: ColumnsType<Row> = [
    { title: 'Kode', dataIndex: 'code', key: 'code' },
    { title: 'Nama', dataIndex: 'name', key: 'name' },
    {
      title: 'Kategori',
      key: 'category',
      render: (_, row) => categoryName(row.category_id),
    },
    { title: 'Unit', key: 'unit', render: (_, row) => unitName(row.unit_id) },
    {
      title: 'CBM/unit',
      dataIndex: 'cbm_per_unit',
      key: 'cbm_per_unit',
      align: 'right',
      render: (value) => Number(value ?? 0).toLocaleString('id-ID'),
    },
  ]

  const supplierColumns: ColumnsType<Row> = [
    { title: 'Kode', dataIndex: 'code', key: 'code' },
    { title: 'Nama', dataIndex: 'name', key: 'name' },
    { title: 'Currency', dataIndex: 'currency', key: 'currency' },
  ]

  const warehouseColumns: ColumnsType<Row> = [
    { title: 'Kode', dataIndex: 'code', key: 'code' },
    { title: 'Nama', dataIndex: 'name', key: 'name' },
    {
      title: 'Tipe',
      dataIndex: 'type',
      key: 'type',
      render: (value: string) => <Tag>{value}</Tag>,
    },
  ]

  const codeNameColumns: ColumnsType<Row> = [
    { title: 'Kode', dataIndex: 'code', key: 'code' },
    { title: 'Nama', dataIndex: 'name', key: 'name' },
  ]

  return (
    <Page
      title="Master Data"
      description="Data master existing bersifat read-only. Perubahan diajukan melalui Master Data Request."
      actions={
        <Input.Search
          allowClear
          placeholder="Cari di tab aktif"
          onChange={(event) => setSearch(event.target.value)}
          style={{ width: 260 }}
        />
      }
    >
      <Tabs
        onChange={() => setSearch('')}
        items={[
          {
            key: 'products',
            label: `Product (${products.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={products.data ?? []}
                columns={productColumns}
                loading={products.isLoading}
                error={products.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'suppliers',
            label: `Supplier (${suppliers.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={suppliers.data ?? []}
                columns={supplierColumns}
                loading={suppliers.isLoading}
                error={suppliers.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'warehouses',
            label: `Warehouse (${warehouses.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={warehouses.data ?? []}
                columns={warehouseColumns}
                loading={warehouses.isLoading}
                error={warehouses.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'divisions',
            label: `Division (${divisions.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={divisions.data ?? []}
                columns={codeNameColumns}
                loading={divisions.isLoading}
                error={divisions.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'categories',
            label: `Category (${categories.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={categories.data ?? []}
                columns={codeNameColumns}
                loading={categories.isLoading}
                error={categories.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'types',
            label: `Type (${types.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={types.data ?? []}
                columns={codeNameColumns}
                loading={types.isLoading}
                error={types.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'units',
            label: `Unit (${units.data?.length ?? 0})`,
            children: (
              <MasterTable
                rows={units.data ?? []}
                columns={[{ title: 'Nama', dataIndex: 'name', key: 'name' }]}
                loading={units.isLoading}
                error={units.error as Error | null}
                search={search}
              />
            ),
          },
          {
            key: 'requests',
            label: 'Pengajuan',
            children: <MasterDataRequestPanel />,
          },
        ]}
      />
    </Page>
  )
}

MasterDataPage.layout = [AppLayout]
