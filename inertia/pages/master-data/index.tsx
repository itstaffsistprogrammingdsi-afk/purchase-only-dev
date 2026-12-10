import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Image, Input, Space, Table, Tabs, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import MasterDataRequestPanel from '~/components/master_data_request_panel'
import DivisionPanel from '~/components/division_panel'
import ProductTypePanel from '~/components/product_type_panel'
import UnitPanel from '~/components/unit_panel'
import WarehousePanel from '~/components/warehouse_panel'
import { apiGet } from '~/lib/api'

type Row = Record<string, unknown> & { id: string }

function useMaster(path: string) {
  return useQuery({
    queryKey: ['master-data', path],
    queryFn: () => apiGet<Row[]>(`/api/master/${path}`),
  })
}

function ProductImage({ path, label }: { path: unknown; label: string }) {
  const [failed, setFailed] = useState(false)

  if (typeof path !== 'string' || !path || failed) {
    return <Tag color="warning">{label} kosong</Tag>
  }

  return (
    <Image
      width={52}
      height={52}
      src={`/${path}`}
      style={{ objectFit: 'cover', borderRadius: 4 }}
      onError={() => setFailed(true)}
    />
  )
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
      scroll={{ x: 'max-content' }}
      pagination={{ pageSize: 15, hideOnSinglePage: true }}
      locale={{ emptyText: 'Tidak ada data master.' }}
    />
  )
}

export default function MasterDataPage() {
  const [search, setSearch] = useState('')
  const products = useMaster('products?include=images')
  const suppliers = useMaster('suppliers')
  const warehouses = useMaster('warehouses')
  const divisions = useMaster('divisions')
  const categories = useMaster('categories')
  const types = useMaster('types')
  const units = useMaster('units')

  const categoryName = (id: unknown) => categories.data?.find((row) => row.id === id)?.name ?? '-'
  const typeName = (id: unknown) => types.data?.find((row) => row.id === id)?.name ?? '-'
  const unitName = (id: unknown) => units.data?.find((row) => row.id === id)?.name ?? '-'

  const productColumns: ColumnsType<Row> = [
    { title: 'Nama', dataIndex: 'name', key: 'name', width: 220 },
    {
      title: 'Foto Front / Side',
      key: 'photos',
      width: 190,
      render: (_, row) => (
        <Space size={6}>
          <ProductImage path={row.front_image_path} label="Front" />
          <ProductImage path={row.side_image_path} label="Side" />
        </Space>
      ),
    },
    {
      title: 'Status Foto',
      key: 'photo_status',
      width: 130,
      render: (_, row) =>
        row.front_image_path && row.side_image_path ? (
          <Tag color="success">Lengkap</Tag>
        ) : (
          <Tag color="warning">Belum lengkap</Tag>
        ),
    },
    { title: 'Kode', dataIndex: 'code', key: 'code', width: 110 },
    { title: 'Nama Dagang', dataIndex: 'trade_name', key: 'trade_name', width: 180 },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      width: 260,
      ellipsis: true,
    },
    {
      title: 'Kategori',
      key: 'category',
      width: 150,
      render: (_, row) => categoryName(row.category_id),
    },
    { title: 'Tipe', key: 'type', width: 150, render: (_, row) => typeName(row.type_id) },
    { title: 'Satuan', key: 'unit', width: 90, render: (_, row) => unitName(row.unit_id) },
    { title: 'Peruntukan', dataIndex: 'allocation', key: 'allocation', width: 150 },
    {
      title: 'CBM per unit',
      dataIndex: 'cbm_per_unit',
      key: 'cbm_per_unit',
      align: 'right',
      width: 120,
      render: (value) => Number(value ?? 0).toFixed(6),
    },
  ]

  const supplierColumns: ColumnsType<Row> = [
    { title: 'Nama', dataIndex: 'name', key: 'name', width: 240 },
    { title: 'Kode', dataIndex: 'code', key: 'code', width: 140 },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      width: 260,
      ellipsis: true,
    },
    {
      title: 'Alamat',
      dataIndex: 'address',
      key: 'address',
      width: 360,
      ellipsis: true,
    },
    { title: 'Kota', dataIndex: 'city', key: 'city', width: 140 },
    { title: 'Mata Uang', dataIndex: 'currency', key: 'currency', width: 110 },
  ]

  const codeNameColumns: ColumnsType<Row> = [
    { title: 'Kode', dataIndex: 'code', key: 'code' },
    { title: 'Nama', dataIndex: 'name', key: 'name' },
  ]

  return (
    <Page
      title="Master Data"
      description="Data master existing bersifat read-only, kecuali Divisi, Tipe Produk, Satuan, dan Gudang yang dikelola langsung di sini. Perubahan master lain diajukan melalui Master Data Request."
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
            children: <WarehousePanel search={search} />,
          },
          {
            key: 'divisions',
            label: `Division (${divisions.data?.length ?? 0})`,
            children: <DivisionPanel search={search} />,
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
            children: <ProductTypePanel search={search} />,
          },
          {
            key: 'units',
            label: `Unit (${units.data?.length ?? 0})`,
            children: <UnitPanel search={search} />,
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
