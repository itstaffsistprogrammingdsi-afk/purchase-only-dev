import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Form, Input, Modal, Popconfirm, Space, Table, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save, Trash2 } from 'lucide-react'
import { usePage } from '@inertiajs/react'
import { apiGet, apiSend } from '~/lib/api'

type DivisionRow = {
  id: string
  name: string
  code: string | null
  description: string | null
}

type DivisionFormValues = {
  name: string
  code: string
  description?: string
}

/**
 * Divisions are the only master table the Purchase App writes directly, so
 * this tab gets its own CRUD controls while the other tabs stay read-only.
 */
export default function DivisionPanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<DivisionRow | null>(null)
  const [form] = Form.useForm<DivisionFormValues>()

  const divisions = useQuery({
    queryKey: ['master-data', 'divisions'],
    queryFn: () => apiGet<DivisionRow[]>('/api/master/divisions'),
  })

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['master-data', 'divisions'] }),
      queryClient.invalidateQueries({ queryKey: ['master', 'divisions'] }),
    ])

  const save = useMutation({
    mutationFn: (values: DivisionFormValues) => {
      const payload = {
        name: values.name.trim(),
        code: values.code.trim(),
        description: values.description?.trim() || null,
      }

      return editing
        ? apiSend('PUT', `/api/master/divisions/${editing.id}`, payload)
        : apiSend('POST', '/api/master/divisions', payload)
    },
    onSuccess: async () => {
      message.success(editing ? 'Divisi diperbarui' : 'Divisi ditambahkan')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/master/divisions/${id}`),
    onSuccess: async () => {
      message.success('Divisi dihapus')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreate() {
    setEditing(null)
    setOpen(true)
  }

  function openEdit(row: DivisionRow) {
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
    const rows = divisions.data ?? []
    const needle = search.trim().toLowerCase()
    if (!needle) return rows

    return rows.filter((row) =>
      [row.name, row.code, row.description].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [divisions.data, search])

  const columns: ColumnsType<DivisionRow> = [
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

  if (divisions.isError) {
    return (
      <Alert
        type="error"
        showIcon
        message="Gagal memuat divisi"
        description={(divisions.error as Error).message}
      />
    )
  }

  return (
    <>
      {canManage && (
        <Space style={{ marginBottom: 16 }}>
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah Divisi
          </Button>
        </Space>
      )}

      <Table
        rowKey="id"
        size="small"
        loading={divisions.isLoading}
        dataSource={filtered}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{ pageSize: 15, hideOnSinglePage: true }}
        locale={{ emptyText: 'Belum ada data divisi.' }}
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
        title={editing ? 'Ubah Divisi' : 'Tambah Divisi'}
        open={open}
        onCancel={close}
        confirmLoading={save.isPending}
        destroyOnHidden
        footer={
          <Space>
            {editing && (
              <Popconfirm
                title="Hapus divisi ini?"
                description="Divisi yang sudah dipakai purchase tidak bisa dihapus."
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
