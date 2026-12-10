import { useQuery } from '@tanstack/react-query'
import { Alert, Table, Tag } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, formatDateTime, statusColors } from '~/lib/api'

type MasterDataRequestRow = {
  id: string
  requestType: string
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  payload: Record<string, unknown>
}

export default function MasterDataRequestsPage() {
  const query = useQuery({
    queryKey: ['master-data-requests'],
    queryFn: () => apiGet<MasterDataRequestRow[]>('/api/master-data-requests'),
  })

  const columns: ColumnsType<MasterDataRequestRow> = [
    {
      title: 'Tipe',
      dataIndex: 'requestType',
      key: 'requestType',
      render: (value: string) => <Tag>{value}</Tag>,
    },
    {
      title: 'Nama diusulkan',
      key: 'name',
      render: (_, row) => String(row.payload?.name ?? '-'),
    },
    {
      title: 'Pemohon',
      key: 'requester',
      render: (_, row) => row.requester?.username ?? '-',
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
      title="Master Data Request"
      description="Pengajuan Product atau Supplier baru. Master resmi tetap dibuat oleh pemilik data existing."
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
        locale={{ emptyText: 'Belum ada pengajuan master data.' }}
      />
    </Page>
  )
}

MasterDataRequestsPage.layout = [AppLayout]
