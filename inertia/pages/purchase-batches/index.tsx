import { useQuery } from '@tanstack/react-query'
import { Alert, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, formatDateTime } from '~/lib/api'

type PurchaseBatchRow = {
  id: string
  batchNumber: string
  purchaseType: string
  country: string | null
  targetCbm: string
  grandTotalCbm: string
  createdAt: string
}

export default function PurchaseBatchesPage() {
  const query = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<PurchaseBatchRow[]>('/api/purchase-batches'),
  })

  const columns: ColumnsType<PurchaseBatchRow> = [
    { title: 'Batch', dataIndex: 'batchNumber', key: 'batchNumber' },
    {
      title: 'Tipe',
      dataIndex: 'purchaseType',
      key: 'purchaseType',
      render: (value: string) => <Tag>{value}</Tag>,
    },
    { title: 'Negara', dataIndex: 'country', key: 'country', render: (value) => value ?? '-' },
    {
      title: 'Target CBM',
      dataIndex: 'targetCbm',
      key: 'targetCbm',
      render: (value: string) => Number(value).toLocaleString('id-ID'),
    },
    {
      title: 'Total CBM',
      dataIndex: 'grandTotalCbm',
      key: 'grandTotalCbm',
      render: (value: string) => Number(value).toLocaleString('id-ID'),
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
      title="Purchase Batch"
      description="Setiap batch memiliki row compatibility purchases dengan ID yang sama."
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
        locale={{ emptyText: 'Belum ada purchase batch.' }}
      />
    </Page>
  )
}

PurchaseBatchesPage.layout = [AppLayout]
