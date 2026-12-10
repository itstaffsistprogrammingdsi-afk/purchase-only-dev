import { useQuery } from '@tanstack/react-query'
import { Alert, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, formatDateTime, statusColors } from '~/lib/api'

type PurchaseRequestRow = {
  id: string
  requestNumber: string
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  items?: { id: string }[]
}

export default function PurchaseRequestsPage() {
  const query = useQuery({
    queryKey: ['purchase-requests'],
    queryFn: () => apiGet<PurchaseRequestRow[]>('/api/purchase-requests'),
  })

  const columns: ColumnsType<PurchaseRequestRow> = [
    { title: 'Nomor', dataIndex: 'requestNumber', key: 'requestNumber' },
    {
      title: 'Pemohon',
      key: 'requester',
      render: (_, row) => row.requester?.username ?? '-',
    },
    {
      title: 'Item',
      key: 'items',
      render: (_, row) => row.items?.length ?? 0,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => <Tag color={statusColors[status]}>{status}</Tag>,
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
      title="Purchase Request"
      description="Daftar permintaan pembelian. Hanya request yang disetujui yang dapat dipenuhi."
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
        locale={{ emptyText: 'Belum ada purchase request.' }}
      />
    </Page>
  )
}

PurchaseRequestsPage.layout = [AppLayout]
