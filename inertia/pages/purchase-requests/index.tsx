import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, apiSend, formatDateTime, statusColors } from '~/lib/api'

type PurchaseRequestRow = {
  id: string
  requestNumber: string
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  items?: { id: string; requestedQty: string; approvedQty: string; fulfilledQty: string }[]
}

type Option = { id: string; name: string; code?: string | null }

const manageRoles = ['superadmin', 'branch_warehouse_staff', 'main_warehouse_supervisor']
const approveRoles = ['superadmin', 'branch_warehouse_staff', 'main_warehouse_supervisor']

export default function PurchaseRequestsPage() {
  const page = usePage()
  const role = (page.props as unknown as { user?: { role?: string } }).user?.role ?? ''
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [rejecting, setRejecting] = useState<PurchaseRequestRow | null>(null)
  const [form] = Form.useForm()
  const [rejectForm] = Form.useForm()

  const requests = useQuery({
    queryKey: ['purchase-requests'],
    queryFn: () => apiGet<PurchaseRequestRow[]>('/api/purchase-requests'),
  })
  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: () => apiGet<Option[]>('/api/master/warehouses'),
  })
  const divisions = useQuery({
    queryKey: ['master', 'divisions'],
    queryFn: () => apiGet<Option[]>('/api/master/divisions'),
  })
  const products = useQuery({
    queryKey: ['master', 'products'],
    queryFn: () => apiGet<Option[]>('/api/master/products'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase-requests'] })

  const create = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      apiSend('POST', '/api/purchase-requests', values),
    onSuccess: async () => {
      message.success('Purchase Request dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) =>
      apiSend('POST', `/api/purchase-requests/${id}/${path}`, body ?? {}),
    onSuccess: async () => {
      message.success('Status diperbarui')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/purchase-requests/${id}`),
    onSuccess: async () => {
      message.success('Purchase Request dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const columns: ColumnsType<PurchaseRequestRow> = useMemo(
    () => [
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
      {
        title: 'Aksi',
        key: 'actions',
        render: (_, row) => {
          const canManage = manageRoles.includes(role)
          const canApprove = approveRoles.includes(role)
          const buttons = []

          if (row.status === 'draft' && canManage) {
            buttons.push(
              <Button
                key="submit"
                size="small"
                type="primary"
                onClick={() => action.mutate({ id: row.id, path: 'submit' })}
              >
                Submit
              </Button>
            )
          }

          if (row.status === 'submitted' && canApprove) {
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

          if (['draft', 'submitted', 'approved'].includes(row.status) && canManage) {
            buttons.push(
              <Popconfirm
                key="cancel"
                title="Batalkan request ini?"
                onConfirm={() => action.mutate({ id: row.id, path: 'cancel' })}
              >
                <Button size="small">Cancel</Button>
              </Popconfirm>
            )
          }

          if (['draft', 'rejected', 'cancelled'].includes(row.status) && canManage) {
            buttons.push(
              <Popconfirm
                key="delete"
                title="Hapus request ini?"
                onConfirm={() => remove.mutate(row.id)}
              >
                <Button size="small" danger>
                  Hapus
                </Button>
              </Popconfirm>
            )
          }

          return buttons.length ? <Space wrap>{buttons}</Space> : '-'
        },
      },
    ],
    [role, action, remove]
  )

  return (
    <Page
      title="Purchase Request"
      description="Buat, submit, setujui, batalkan, atau hapus request sesuai status dan role."
      actions={
        manageRoles.includes(role) ? (
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
            Buat Purchase Request
          </Button>
        ) : null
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
        locale={{ emptyText: 'Belum ada purchase request.' }}
      />

      <Modal
        title="Buat Purchase Request"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={create.isPending}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) =>
            create.mutate({
              requesterWarehouseId: values.requesterWarehouseId,
              sourceWarehouseId: values.sourceWarehouseId,
              requesterDivisionId: values.requesterDivisionId,
              notes: values.notes,
              items: [{ productId: values.productId, requestedQty: values.requestedQty }],
            })
          }
        >
          <Form.Item
            name="requesterWarehouseId"
            label="Gudang pemohon"
            rules={[{ required: true }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              options={(warehouses.data ?? []).map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="sourceWarehouseId" label="Gudang sumber" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(warehouses.data ?? []).map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="requesterDivisionId" label="Divisi" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(divisions.data ?? []).map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="productId" label="Produk" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(products.data ?? []).map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
          <Form.Item name="requestedQty" label="Quantity" rules={[{ required: true }]}>
            <InputNumber min={1} precision={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="notes" label="Catatan">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Reject ${rejecting?.requestNumber ?? ''}`}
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
            action.mutate(
              { id: rejecting.id, path: 'reject', body: { notes: values.notes } },
              { onSuccess: () => setRejecting(null) }
            )
          }}
        >
          <Form.Item name="notes" label="Alasan penolakan" rules={[{ required: true }]}>
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

PurchaseRequestsPage.layout = [AppLayout]
