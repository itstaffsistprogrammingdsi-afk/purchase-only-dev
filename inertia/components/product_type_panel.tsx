import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Popconfirm, Space, Table, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save, Trash2 } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import { apiGet, apiSend } from '~/lib/api'

type ProductTypeRow = {
  id: string
  name: string
  code: string | null
  description: string | null
}

type ProductTypeFormValues = {
  name: string
  code: string
  description?: string
}

/**
 * Product types are maintained directly in the Purchase App alongside
 * divisions; other master data tabs stay read-only.
 */
export default function ProductTypePanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<ProductTypeRow | null>(null)
  const [form] = Form.useForm<ProductTypeFormValues>()

  const types = useQuery({
    queryKey: ['master-data', 'types'],
    queryFn: () => apiGet<ProductTypeRow[]>('/api/master/types'),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['master-data', 'types'] }),
      queryClient.invalidateQueries({ queryKey: ['master', 'types'] }),
    ])

  const save = useMutation({
    mutationFn: (values: ProductTypeFormValues) => {
      const payload = {
        name: values.name.trim(),
        code: values.code.trim(),
        description: values.description?.trim() || null,
      }

      return editing
        ? apiSend('PUT', `/api/master/types/${editing.id}`, payload)
        : apiSend('POST', '/api/master/types', payload)
    },
    onSuccess: async () => {
      message.success(editing ? 'Tipe produk diperbarui' : 'Tipe produk ditambahkan')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/master/types/${id}`),
    onSuccess: async () => {
      message.success('Tipe produk dihapus')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreate() {
    setEditing(null)
    setOpen(true)
  }

  function openEdit(row: ProductTypeRow) {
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
        code: editing.code ?? '',
        description: editing.description ?? '',
      })
    } else {
      form.resetFields()
    }
  }, [open, editing, form])

  const filtered = useMemo(() => {
    const rows = types.data ?? []
    const needle = search.trim().toLowerCase()
    if (!needle) return rows

    return rows.filter((row) =>
      [row.name, row.code, row.description].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [types.data, search])

  const columns: ColumnsType<ProductTypeRow> = [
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
  ]

  if (types.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Gagal memuat tipe produk"
        description={(types.error as Error).message}
      />
    )
  }

  return (
    <>
      {canManage && (
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah Tipe Produk
          </Button>
        </Space>
      )}

      <Table
        rowKey="id"
        size="small"
        loading={types.isLoading}
        dataSource={filtered}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 15, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada data tipe produk.' }}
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
        title={editing ? 'Ubah Tipe Produk' : 'Tambah Tipe Produk'}
        open={open}
        onCancel={close}
        confirmLoading={save.isPending}
        destroyOnHidden
        footer={
          <Space>
            {editing && (
              <Popconfirm
                title="Hapus tipe produk ini?"
                description="Tipe produk yang sudah dipakai produk tidak bisa dihapus."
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
        <Form form={form} layout="vertical" onFinish={(values) => save.mutate(values)}>
          <Form.Item name="name" label="Nama" rules={[{ required: true, whitespace: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="code" label="Kode" rules={[{ required: true, whitespace: true }]}>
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
