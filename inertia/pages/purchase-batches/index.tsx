import { useState } from 'react'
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
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import { apiGet, apiSend, formatDateTime } from '~/lib/api'

type PurchaseBatchRow = {
  id: string
  batchNumber: string
  purchaseType: string
  country: string | null
  departureDate: string | null
  exchangeRate: string | null
  targetCbm: string
  grandTotalCbm: string
  createdAt: string
}

type BatchFormValues = {
  batchNumber?: string
  purchaseType: 'import' | 'local'
  country?: string
  departureDate?: string
  exchangeRate?: number
  targetCbm?: number
}

export default function PurchaseBatchesPage() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<PurchaseBatchRow | null>(null)
  const [form] = Form.useForm<BatchFormValues>()
  const purchaseType = Form.useWatch('purchaseType', form)

  const batches = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<PurchaseBatchRow[]>('/api/purchase-batches'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase-batches'] })

  const save = useMutation({
    mutationFn: (values: BatchFormValues) =>
      editing
        ? apiSend('PUT', `/api/purchase-batches/${editing.id}`, values)
        : apiSend('POST', '/api/purchase-batches', values),
    onSuccess: async () => {
      message.success(editing ? 'Batch diperbarui' : 'Batch dibuat')
      setOpen(false)
      setEditing(null)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/purchase-batches/${id}`),
    onSuccess: async () => {
      message.success('Batch dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreate() {
    setEditing(null)
    form.resetFields()
    setOpen(true)
  }

  function openEdit(row: PurchaseBatchRow) {
    setEditing(row)
    form.setFieldsValue({
      batchNumber: row.batchNumber,
      purchaseType: row.purchaseType as 'import' | 'local',
      country: row.country ?? undefined,
      departureDate: row.departureDate ? row.departureDate.slice(0, 10) : undefined,
      exchangeRate: row.exchangeRate ? Number(row.exchangeRate) : undefined,
      targetCbm: Number(row.targetCbm),
    })
    setOpen(true)
  }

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
    {
      title: 'Aksi',
      key: 'actions',
      render: (_, row) => (
        <Space>
          <Button size="small" onClick={() => openEdit(row)}>
            Edit
          </Button>
          <Popconfirm
            title="Hapus batch ini? Compatibility row purchases juga dihapus."
            onConfirm={() => remove.mutate(row.id)}
          >
            <Button size="small" danger>
              Hapus
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <Page
      title="Purchase Batch"
      description="CRUD keberangkatan. Edit/delete diblokir jika batch sudah dipakai pembelian atau detail."
      actions={
        <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
          Tambah Batch
        </Button>
      }
    >
      {batches.isError && (
        <Alert
          type="error"
          showIcon
          message="Gagal memuat data"
          description={(batches.error as Error).message}
          style={{ marginBottom: 16 }}
        />
      )}

      <Table
        rowKey="id"
        loading={batches.isLoading}
        dataSource={batches.data ?? []}
        columns={columns}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada purchase batch.' }}
      />

      <Modal
        title={editing ? `Edit ${editing.batchNumber}` : 'Tambah Batch'}
        open={open}
        onCancel={() => {
          setOpen(false)
          setEditing(null)
        }}
        onOk={() => form.submit()}
        confirmLoading={save.isPending}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ purchaseType: 'local', targetCbm: 0 }}
          onFinish={(values) => save.mutate(values)}
        >
          <Form.Item name="batchNumber" label="Nomor batch">
            <Input placeholder="Kosongkan untuk dibuat otomatis" />
          </Form.Item>
          <Form.Item name="purchaseType" label="Tipe" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'local', label: 'Local' },
                { value: 'import', label: 'Import' },
              ]}
            />
          </Form.Item>
          {purchaseType === 'import' && (
            <Form.Item
              name="country"
              label="Negara (ISO alpha-3)"
              rules={[{ required: true, len: 3 }]}
            >
              <Input maxLength={3} placeholder="CHN" />
            </Form.Item>
          )}
          <Form.Item name="departureDate" label="Tanggal keberangkatan">
            <Input type="date" />
          </Form.Item>
          <Form.Item name="exchangeRate" label="Exchange rate">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="targetCbm" label="Target CBM">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

PurchaseBatchesPage.layout = [AppLayout]
