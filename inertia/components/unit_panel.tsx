import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Popconfirm, Space, Table, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save, Trash2 } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import { apiGet, apiSend } from '~/lib/api'

type UnitRow = {
  id: string
  name: string
  description: string | null
}

type UnitFormValues = {
  name: string
  description?: string
}

/**
 * Product units are maintained directly in the Purchase App alongside
 * divisions and product types; other master data tabs stay read-only.
 */
export default function UnitPanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<UnitRow | null>(null)
  const [form] = Form.useForm<UnitFormValues>()

  const units = useQuery({
    queryKey: ['master-data', 'units'],
    queryFn: () => apiGet<UnitRow[]>('/api/master/units'),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['master-data', 'units'] }),
      queryClient.invalidateQueries({ queryKey: ['master', 'units'] }),
    ])

  const save = useMutation({
    mutationFn: (values: UnitFormValues) => {
      const payload = {
        name: values.name.trim(),
        description: values.description?.trim() || null,
      }

      return editing
        ? apiSend('PUT', `/api/master/units/${editing.id}`, payload)
        : apiSend('POST', '/api/master/units', payload)
    },
    onSuccess: async () => {
      message.success(editing ? 'Satuan produk diperbarui' : 'Satuan produk ditambahkan')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/master/units/${id}`),
    onSuccess: async () => {
      message.success('Satuan produk dihapus')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreate() {
    setEditing(null)
    setOpen(true)
  }

  function openEdit(row: UnitRow) {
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
        description: editing.description ?? '',
      })
    } else {
      form.resetFields()
    }
  }, [open, editing, form])

  const filtered = useMemo(() => {
    const rows = units.data ?? []
    const needle = search.trim().toLowerCase()
    if (!needle) return rows

    return rows.filter((row) =>
      [row.name, row.description].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [units.data, search])

  const columns: ColumnsType<UnitRow> = [
    { title: 'Nama', dataIndex: 'name', key: 'name' },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value ?? '-',
    },
  ]

  if (units.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Gagal memuat satuan produk"
        description={(units.error as Error).message}
      />
    )
  }

  return (
    <>
      {canManage && (
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah Satuan Produk
          </Button>
        </Space>
      )}

      <Table
        rowKey="id"
        size="small"
        loading={units.isLoading}
        dataSource={filtered}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 15, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada data satuan produk.' }}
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
        title={editing ? 'Ubah Satuan Produk' : 'Tambah Satuan Produk'}
        open={open}
        onCancel={close}
        confirmLoading={save.isPending}
        destroyOnHidden
        footer={
          <Space>
            {editing && (
              <Popconfirm
                title="Hapus satuan produk ini?"
                description="Satuan yang sudah dipakai produk tidak bisa dihapus."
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
          <Form.Item name="description" label="Deskripsi">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
