import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
  message,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save, Trash2 } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import { apiGet, apiSend } from '~/lib/api'

type WarehouseRow = {
  id: string
  name: string
  code: string
  type: 'main' | 'branch'
  location: string | null
  description: string | null
}

type WarehouseFormValues = {
  name: string
  code: string
  type: 'main' | 'branch'
  location?: string
  description?: string
}

/**
 * Warehouses are maintained directly in the Purchase App alongside the other
 * purchase-owned master lists.
 */
export default function WarehousePanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<WarehouseRow | null>(null)
  const [form] = Form.useForm<WarehouseFormValues>()

  const warehouses = useQuery({
    queryKey: ['master-data', 'warehouses'],
    queryFn: () => apiGet<WarehouseRow[]>('/api/master/warehouses'),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['master-data', 'warehouses'] }),
      queryClient.invalidateQueries({ queryKey: ['master', 'warehouses'] }),
    ])

  const save = useMutation({
    mutationFn: (values: WarehouseFormValues) => {
      const payload = {
        name: values.name.trim(),
        code: values.code.trim(),
        type: values.type,
        location: values.location?.trim() || null,
        description: values.description?.trim() || null,
      }

      return editing
        ? apiSend('PUT', `/api/master/warehouses/${editing.id}`, payload)
        : apiSend('POST', '/api/master/warehouses', payload)
    },
    onSuccess: async () => {
      message.success(editing ? 'Gudang diperbarui' : 'Gudang ditambahkan')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/master/warehouses/${id}`),
    onSuccess: async () => {
      message.success('Gudang dihapus')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreate() {
    setEditing(null)
    setOpen(true)
  }

  function openEdit(row: WarehouseRow) {
    setEditing(row)
    setOpen(true)
  }

  function close() {
    setOpen(false)
    setEditing(null)
  }

  useEffect(() => {
    if (!open) return

    if (editing) {
      form.setFieldsValue({
        name: editing.name,
        code: editing.code,
        type: editing.type,
        location: editing.location ?? '',
        description: editing.description ?? '',
      })
    } else {
      form.resetFields()
    }
  }, [open, editing, form])

  const filtered = useMemo(() => {
    const rows = warehouses.data ?? []
    const needle = search.trim().toLowerCase()
    if (!needle) return rows

    return rows.filter((row) =>
      [row.name, row.code, row.type, row.location, row.description].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [warehouses.data, search])

  const columns: ColumnsType<WarehouseRow> = [
    { title: 'Nama', dataIndex: 'name', key: 'name' },
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Tipe',
      dataIndex: 'type',
      key: 'type',
      render: (value: string) => (
        <Tag color={value === 'main' ? 'blue' : 'default'}>
          {value === 'main' ? 'Gudang Utama' : 'Gudang Cabang'}
        </Tag>
      ),
    },
    {
      title: 'Lokasi',
      dataIndex: 'location',
      key: 'location',
      render: (value: string | null) => value ?? '-',
    },
  ]

  if (warehouses.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Gagal memuat gudang"
        description={(warehouses.error as Error).message}
      />
    )
  }

  return (
    <>
      {canManage && (
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah Gudang
          </Button>
        </Space>
      )}

      <Table
        rowKey="id"
        size="small"
        loading={warehouses.isLoading}
        dataSource={filtered}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 15, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada data gudang.' }}
        onRow={
          canManage
            ? (row) => ({
                onClick: () => openEdit(row),
                style: { cursor: 'pointer' },
              })
            : undefined
        }
      />

      <Modal
        title={editing ? 'Ubah Gudang' : 'Tambah Gudang'}
        open={open}
        onCancel={close}
        confirmLoading={save.isPending}
        destroyOnHidden
        footer={
          <Space>
            {editing && (
              <Popconfirm
                title="Hapus gudang ini?"
                description="Gudang yang sudah dipakai purchase atau stok tidak bisa dihapus."
                onConfirm={() => remove.mutate(editing.id)}
                okText="Ya"
                cancelText="Tidak"
              >
                <Button danger icon={<Trash2 size={16} />} loading={remove.isPending}>
                  Hapus
                </Button>
              </Popconfirm>
            )}
            <Button onClick={close}>Batal</Button>
            <Button
              type="primary"
              icon={<Save size={16} />}
              loading={save.isPending}
              onClick={() => form.submit()}
            >
              Simpan
            </Button>
          </Space>
        }
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ type: 'branch' }}
          onFinish={(values) => save.mutate(values)}
        >
          <Form.Item name="name" label="Nama" rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="code" label="Kode" rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="type" label="Tipe" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'main', label: 'Gudang Utama' },
                { value: 'branch', label: 'Gudang Cabang' },
              ]}
            />
          </Form.Item>
          <Form.Item name="location" label="Lokasi">
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Deskripsi">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
