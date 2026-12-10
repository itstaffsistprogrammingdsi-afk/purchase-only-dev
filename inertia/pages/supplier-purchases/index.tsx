import { useQuery } from '@tanstack/react-query'
import { Alert, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, formatDateTime, statusColors } from '~/lib/api'

type SupplierPurchaseRow = {
  id: string
  internalNumber: string
  status: string
  currency: string
  totalAmount: string
  totalPaid: string
  createdAt: string
  supplier?: { name: string } | null
  batch?: { batchNumber: string } | null
}

export default function SupplierPurchasesPage() {
  const query = useQuery({
    queryKey: ['supplier-purchases'],
    queryFn: () => apiGet<SupplierPurchaseRow[]>('/api/supplier-purchases'),
  })

  const columns: ColumnsType<SupplierPurchaseRow> = [
    { title: 'Nomor', dataIndex: 'internalNumber', key: 'internalNumber' },
    {
      title: 'Batch',
      key: 'batch',
      render: (_, row) => row.batch?.batchNumber ?? '-',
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
      render: (status: string) => <Tag color={statusColors[status]}>{status}</Tag>,
    },
    {
      title: 'Total',
      dataIndex: 'totalAmount',
      key: 'totalAmount',
      align: 'right',
      render: (value: string, row) => `${row.currency} ${Number(value).toLocaleString('id-ID')}`,
    },
    {
      title: 'Dibayar',
      dataIndex: 'totalPaid',
      key: 'totalPaid',
      align: 'right',
      render: (value: string, row) => `${row.currency} ${Number(value).toLocaleString('id-ID')}`,
    },
    {
      title: 'Dibuat',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
  ]

  return (
    <Page
      title="Pembelian"
      description="Draft Supplier Purchase. Finalisasi membuat Purchase Detail dengan compatibility bridge."
    >
      {query.isError && (
        <Alert
          type="error"
          showIcon
          message="Gagal memuat data"
          description={(query.error as Error).message}
          style={{ marginBottom: 16 }}
        />
      )}

      <Table
        rowKey="id"
        loading={query.isLoading}
        dataSource={query.data ?? []}
        columns={columns}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada pembelian.' }}
      />
    </Page>
  )
}

SupplierPurchasesPage.layout = [AppLayout]
