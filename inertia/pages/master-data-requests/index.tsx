import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Select, Space, Table, Tag, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, apiSend, formatDateTime, statusColors } from '~/lib/api'

type MasterDataRequestRow = {
  id: string
  requestType: 'product' | 'supplier'
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  payload: Record<string, unknown>
}

type Option = { id: string; name: string; code?: string | null }

const reviewRoles = ['superadmin', 'main_warehouse_supervisor']

export default function MasterDataRequestsPage() {
  const page = usePage()
  const role = (page.props as unknown as { user?: { role?: string } }).user?.role ?? ''
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [rejecting, setRejecting] = useState<MasterDataRequestRow | null>(null)
  const [fulfilling, setFulfilling] = useState<MasterDataRequestRow | null>(null)
  const [form] = Form.useForm()
  const [rejectForm] = Form.useForm()
  const [fulfillForm] = Form.useForm()

  const requests = useQuery({
    queryKey: ['master-data-requests'],
    queryFn: () => apiGet<MasterDataRequestRow[]>('/api/master-data-requests'),
  })
  const products = useQuery({
    queryKey: ['master', 'products'],
    queryFn: () => apiGet<Option[]>('/api/master/products'),
  })
  const suppliers = useQuery({
    queryKey: ['master', 'suppliers'],
    queryFn: () => apiGet<Option[]>('/api/master/suppliers'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['master-data-requests'] })

  const create = useMutation({
    mutationFn: (values: { requestType: 'product' | 'supplier'; name: string; notes?: string }) =>
      apiSend('POST', '/api/master-data-requests', {
        requestType: values.requestType,
        payload: { name: values.name },
        notes: values.notes,
      }),
    onSuccess: async () => {
      message.success('Pengajuan master data dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) =>
      apiSend('POST', `/api/master-data-requests/${id}/${path}`, body ?? {}),
    onSuccess: async () => {
      message.success('Status diperbarui')
      setRejecting(null)
      setFulfilling(null)
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const columns: ColumnsType<MasterDataRequestRow> = useMemo(
    () => [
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
      {
        title: 'Aksi',
        key: 'actions',
        render: (_, row) => {
          if (!reviewRoles.includes(role)) return '-'
          const buttons = []

          if (row.status === 'submitted') {
            buttons.push(
              <Button
                key="approve"
                size="small"
                type="primary"
                onClick={() => action.mutate({ id: row.id, path: 'approve' })}
              >
                Approve
              </Button>,
              <Button key="reject" size="small" danger onClick={() => setRejecting(row)}>
                Reject
              </Button>
            )
          }

          if (['submitted', 'approved'].includes(row.status)) {
            buttons.push(
              <Button key="fulfill" size="small" onClick={() => setFulfilling(row)}>
                Fulfill
              </Button>
            )
          }

          return buttons.length ? <Space wrap>{buttons}</Space> : '-'
        },
      },
    ],
    [role, action]
  )

  const fulfillOptions =
    fulfilling?.requestType === 'supplier' ? (suppliers.data ?? []) : (products.data ?? [])

  return (
    <Page
      title="Master Data Request"
      description="Ajukan Product/Supplier baru. Master resmi tetap dibuat pemilik data existing."
      actions={
        <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
          Ajukan Master Data
        </Button>
      }
    >
      {requests.isError && (
        <Alert
          type="error"
          showIcon
          message="Gagal memuat data"
          description={(requests.error as Error).message}
          style={{ marginBottom: 16 }}
        />
      )}

      <Table
        rowKey="id"
        loading={requests.isLoading}
        dataSource={requests.data ?? []}
        columns={columns}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada pengajuan master data.' }}
      />

      <Modal
        title="Ajukan Master Data"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={create.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values)}>
          <Form.Item name="requestType" label="Tipe" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'product', label: 'Product' },
                { value: 'supplier', label: 'Supplier' },
              ]}
            />
          </Form.Item>
          <Form.Item name="name" label="Nama yang diusulkan" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="notes" label="Catatan">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Reject ${String(rejecting?.payload?.name ?? '')}`}
        open={Boolean(rejecting)}
        onCancel={() => setRejecting(null)}
        onOk={() => rejectForm.submit()}
        confirmLoading={action.isPending}
        destroyOnHidden
      >
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={(values) => {
            if (!rejecting) return
            action.mutate({ id: rejecting.id, path: 'reject', body: { notes: values.notes } })
          }}
        >
          <Form.Item name="notes" label="Alasan penolakan" rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Fulfill ${String(fulfilling?.payload?.name ?? '')}`}
        open={Boolean(fulfilling)}
        onCancel={() => setFulfilling(null)}
        onOk={() => fulfillForm.submit()}
        confirmLoading={action.isPending}
        destroyOnHidden
      >
        <Form
          form={fulfillForm}
          layout="vertical"
          onFinish={(values) => {
            if (!fulfilling) return
            action.mutate({
              id: fulfilling.id,
              path: 'fulfill',
              body: { resolvedMasterId: values.resolvedMasterId },
            })
          }}
        >
          <Form.Item
            name="resolvedMasterId"
            label={`Pilih ${fulfilling?.requestType === 'supplier' ? 'Supplier' : 'Product'} resmi`}
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={fulfillOptions.map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

MasterDataRequestsPage.layout = [AppLayout]
