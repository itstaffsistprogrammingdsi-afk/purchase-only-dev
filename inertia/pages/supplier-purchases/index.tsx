import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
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
import { apiGet, apiSend, formatDateTime, statusColors } from '~/lib/api'

type Option = { id: string; name: string; code?: string | null; batchNumber?: string }

type SupplierPurchaseRow = {
  id: string
  internalNumber: string
  status: string
  currency: string
  totalAmount: string
  totalPaid: string
  supplierInvoiceNumber: string | null
  createdAt: string
  supplier?: { name: string } | null
  batch?: { batchNumber: string } | null
}

type DraftItem = {
  id: string
  qty: number
  pricePerUnit: string
  product?: { name: string; code: string | null } | null
}

type DetailRow = {
  id: string
  qty: number
  code: string | null
  totalPrice: string | null
  product?: { name: string } | null
}

type SupplierPurchaseDetail = SupplierPurchaseRow & {
  draftItems?: DraftItem[]
  details?: DetailRow[]
}

export default function SupplierPurchasesPage() {
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [form] = Form.useForm()
  const [itemForm] = Form.useForm()

  const purchases = useQuery({
    queryKey: ['supplier-purchases'],
    queryFn: () => apiGet<SupplierPurchaseRow[]>('/api/supplier-purchases'),
  })
  const batches = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<Option[]>('/api/purchase-batches'),
  })
  const suppliers = useQuery({
    queryKey: ['master', 'suppliers'],
    queryFn: () => apiGet<Option[]>('/api/master/suppliers'),
  })
  const products = useQuery({
    queryKey: ['master', 'products'],
    queryFn: () => apiGet<Option[]>('/api/master/products'),
  })
  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: () => apiGet<Option[]>('/api/master/warehouses'),
  })
  const divisions = useQuery({
    queryKey: ['master', 'divisions'],
    queryFn: () => apiGet<Option[]>('/api/master/divisions'),
  })

  const detail = useQuery({
    queryKey: ['supplier-purchase', selectedId],
    queryFn: () => apiGet<SupplierPurchaseDetail>(`/api/supplier-purchases/${selectedId}`),
    enabled: Boolean(selectedId),
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['supplier-purchases'] })
    if (selectedId) {
      await queryClient.invalidateQueries({ queryKey: ['supplier-purchase', selectedId] })
    }
  }

  const create = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      apiSend('POST', '/api/supplier-purchases', values),
    onSuccess: async () => {
      message.success('Pembelian draft dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const addItem = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      apiSend('POST', `/api/supplier-purchases/${selectedId}/items`, values),
    onSuccess: async () => {
      message.success('Item ditambahkan')
      itemForm.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const removeItem = useMutation({
    mutationFn: (itemId: string) =>
      apiSend('DELETE', `/api/supplier-purchases/${selectedId}/items/${itemId}`),
    onSuccess: async () => {
      message.success('Item dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      apiSend('POST', `/api/supplier-purchases/${selectedId}/${path}`, body ?? {}),
    onSuccess: async () => {
      message.success('Status diperbarui')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const columns: ColumnsType<SupplierPurchaseRow> = useMemo(
    () => [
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
        title: 'Dibuat',
        dataIndex: 'createdAt',
        key: 'createdAt',
        render: (value: string) => formatDateTime(value),
      },
      {
        title: 'Aksi',
        key: 'actions',
        render: (_, row) => (
          <Button size="small" type="primary" onClick={() => setSelectedId(row.id)}>
            Kelola
          </Button>
        ),
      },
    ],
    []
  )

  const itemColumns: ColumnsType<DraftItem> = [
    {
      title: 'Produk',
      key: 'product',
      render: (_, row) => row.product?.name ?? '-',
    },
    { title: 'Qty', dataIndex: 'qty', key: 'qty', align: 'right' },
    {
      title: 'Harga',
      dataIndex: 'pricePerUnit',
      key: 'pricePerUnit',
      align: 'right',
      render: (value: string) => Number(value).toLocaleString('id-ID'),
    },
    {
      title: '',
      key: 'remove',
      render: (_, row) => (
        <Popconfirm title="Hapus item ini?" onConfirm={() => removeItem.mutate(row.id)}>
          <Button size="small" danger>
            Hapus
          </Button>
        </Popconfirm>
      ),
    },
  ]

  const detailColumns: ColumnsType<DetailRow> = [
    {
      title: 'Produk',
      key: 'product',
      render: (_, row) => row.product?.name ?? '-',
    },
    { title: 'Qty', dataIndex: 'qty', key: 'qty', align: 'right' },
    { title: 'Kode detail', dataIndex: 'code', key: 'code' },
    {
      title: 'Total',
      dataIndex: 'totalPrice',
      key: 'totalPrice',
      align: 'right',
      render: (value: string | null) => Number(value ?? 0).toLocaleString('id-ID'),
    },
  ]

  const current = detail.data

  return (
    <Page
      title="Pembelian"
      description="Buat draft, tambah item, lalu finalisasi untuk membuat Purchase Detail dan snapshot BOM."
      actions={
        <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
          Buat Pembelian
        </Button>
      }
    >
      {purchases.isError && (
        <Alert
          type="error"
          showIcon
          message="Gagal memuat data"
          description={(purchases.error as Error).message}
          style={{ marginBottom: 16 }}
        />
      )}

      <Table
        rowKey="id"
        loading={purchases.isLoading}
        dataSource={purchases.data ?? []}
        columns={columns}
        pagination={{ pageSize: 10, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada pembelian.' }}
      />

      <Modal
        title="Buat Pembelian"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={create.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(values) => create.mutate(values)}>
          <Form.Item name="purchaseBatchId" label="Keberangkatan" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(batches.data ?? []).map((row) => ({
                value: row.id,
                label: row.batchNumber ?? row.name,
              }))}
            />
          </Form.Item>
          <Form.Item name="supplierId" label="Supplier" rules={[{ required: true }]}>
            <Select
              showSearch
              optionFilterProp="label"
              options={(suppliers.data ?? []).map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="supplierInvoiceNumber"
            label="Nomor invoice supplier"
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item
            name="currency"
            label="Currency"
            initialValue="IDR"
            rules={[{ required: true }]}
          >
            <Input maxLength={3} />
          </Form.Item>
          <Form.Item name="exchangeRate" label="Exchange rate">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="dueDate" label="Due date">
            <Input type="date" />
          </Form.Item>
          <Form.Item name="notes" label="Catatan">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={current?.internalNumber ?? 'Detail Pembelian'}
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        width={720}
        destroyOnHidden
      >
        {detail.isError && (
          <Alert type="error" showIcon message={(detail.error as Error).message} />
        )}

        {current && (
          <>
            <Descriptions column={2} size="small" bordered style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Status">
                <Tag color={statusColors[current.status]}>{current.status}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Batch">
                {current.batch?.batchNumber ?? '-'}
              </Descriptions.Item>
              <Descriptions.Item label="Supplier">
                {current.supplier?.name ?? '-'}
              </Descriptions.Item>
              <Descriptions.Item label="Invoice">
                {current.supplierInvoiceNumber ?? '-'}
              </Descriptions.Item>
              <Descriptions.Item label="Total">
                {current.currency} {Number(current.totalAmount).toLocaleString('id-ID')}
              </Descriptions.Item>
              <Descriptions.Item label="Dibayar">
                {current.currency} {Number(current.totalPaid).toLocaleString('id-ID')}
              </Descriptions.Item>
            </Descriptions>

            {current.status === 'draft' ? (
              <>
                <Space style={{ marginBottom: 12 }}>
                  <Popconfirm
                    title="Finalisasi sekarang? Detail akan dibuat permanen."
                    onConfirm={() => action.mutate({ path: 'finalize' })}
                  >
                    <Button type="primary" loading={action.isPending}>
                      Finalisasi
                    </Button>
                  </Popconfirm>
                  <Popconfirm
                    title="Batalkan pembelian draft ini?"
                    onConfirm={() => action.mutate({ path: 'cancel' })}
                  >
                    <Button danger>Cancel</Button>
                  </Popconfirm>
                </Space>

                <Table
                  rowKey="id"
                  size="small"
                  loading={detail.isLoading}
                  dataSource={current.draftItems ?? []}
                  columns={itemColumns}
                  pagination={false}
                  locale={{ emptyText: 'Belum ada item.' }}
                  style={{ marginBottom: 16 }}
                />

                <Form
                  form={itemForm}
                  layout="inline"
                  onFinish={(values) => addItem.mutate(values)}
                  style={{ marginBottom: 8 }}
                >
                  <Form.Item name="productId" rules={[{ required: true }]}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder="Produk"
                      style={{ width: 200 }}
                      options={(products.data ?? []).map((row) => ({
                        value: row.id,
                        label: `${row.name} (${row.code ?? '-'})`,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item name="qty" rules={[{ required: true }]}>
                    <InputNumber min={1} precision={0} placeholder="Qty" style={{ width: 90 }} />
                  </Form.Item>
                  <Form.Item name="pricePerUnit" rules={[{ required: true }]}>
                    <InputNumber min={0} placeholder="Harga" style={{ width: 130 }} />
                  </Form.Item>
                  <Form.Item name="targetWarehouseId" rules={[{ required: true }]}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder="Gudang tujuan"
                      style={{ width: 170 }}
                      options={(warehouses.data ?? []).map((row) => ({
                        value: row.id,
                        label: row.name,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item name="targetDivisionId" rules={[{ required: true }]}>
                    <Select
                      showSearch
                      optionFilterProp="label"
                      placeholder="Divisi tujuan"
                      style={{ width: 150 }}
                      options={(divisions.data ?? []).map((row) => ({
                        value: row.id,
                        label: row.name,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={addItem.isPending}>
                      Tambah
                    </Button>
                  </Form.Item>
                </Form>
              </>
            ) : (
              <Table
                rowKey="id"
                size="small"
                loading={detail.isLoading}
                dataSource={current.details ?? []}
                columns={detailColumns}
                pagination={false}
                locale={{ emptyText: 'Belum ada detail.' }}
              />
            )}
          </>
        )}
      </Drawer>
    </Page>
  )
}

SupplierPurchasesPage.layout = [AppLayout]
