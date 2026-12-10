import { useEffect, useMemo, useState } from 'react'
import { App, Button, Form, Input, Modal, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { usePage } from '@inertiajs/react'
import DataTable from '~/components/data_table'
import FormSection from '~/components/form_section'
import RowActions from '~/components/row_actions'
import StatusTag from '~/components/status_tag'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend } from '~/lib/api'
import { focusFirstError } from '~/lib/forms'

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

export default function WarehousePanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const { message } = App.useApp()
  const confirm = useConfirmAction()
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

  const deleteAction = (row: WarehouseRow) =>
    confirm({
      title: `Hapus gudang ${row.name}?`,
      description:
        'Gudang yang masih dipakai purchase, stok, inbound, atau outbound tidak bisa dihapus.',
      okText: 'Hapus gudang',
      danger: true,
      onConfirm: () => remove.mutate(row.id),
    })

  const columns: ColumnsType<WarehouseRow> = [
    { title: 'Nama gudang', dataIndex: 'name', key: 'name' },
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      width: 120,
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Tipe',
      dataIndex: 'type',
      key: 'type',
      width: 150,
      render: (value: string) => <StatusTag status={value} />,
    },
    {
      title: 'Lokasi',
      dataIndex: 'location',
      key: 'location',
      width: 160,
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value ?? '—',
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 64,
      align: 'right',
      render: (_, row) =>
        canManage ? (
          <RowActions
            label={`Aksi gudang ${row.name}`}
            items={[
              { key: 'edit', label: 'Ubah gudang', onClick: () => openEdit(row) },
              {
                key: 'delete',
                label: 'Hapus gudang',
                danger: true,
                onClick: () => deleteAction(row),
              },
            ]}
          />
        ) : (
          <span className="muted">—</span>
        ),
    },
  ]

  return (
    <>
      <div className="panel-toolbar">
        <span className="muted">{filtered.length} gudang</span>
        {canManage && (
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah gudang
          </Button>
        )}
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={warehouses.isLoading}
        error={warehouses.error as Error | null}
        onRetry={() => warehouses.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada gudang"
        emptyDescription="Gudang dipakai sebagai asal, tujuan, dan lokasi stok purchase."
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
              Tambah gudang pertama
            </Button>
          ) : undefined
        }
        pageSize={15}
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Gudang</span>
                <span className="data-card__title">{row.name}</span>
                <span className="data-card__subtitle">{row.code}</span>
              </div>
              <StatusTag status={row.type} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Lokasi</span>
                <span className="value">{row.location ?? '—'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Deskripsi</span>
                <span className="value">{row.description ?? '—'}</span>
              </div>
            </div>
            {canManage && (
              <div className="data-card__actions">
                <RowActions
                  label={`Aksi gudang ${row.name}`}
                  items={[
                    { key: 'edit', label: 'Ubah gudang', onClick: () => openEdit(row) },
                    {
                      key: 'delete',
                      label: 'Hapus gudang',
                      danger: true,
                      onClick: () => deleteAction(row),
                    },
                  ]}
                />
              </div>
            )}
          </>
        )}
      />

      <Modal
        title={editing ? 'Ubah gudang' : 'Tambah gudang'}
        open={open}
        onCancel={close}
        onOk={() => form.submit()}
        okText={editing ? 'Simpan perubahan' : 'Tambah gudang'}
        cancelText="Batal"
        confirmLoading={save.isPending}
        destroyOnHidden
        width={620}
        className="app-modal"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span>
              {editing && (
                <Button danger onClick={() => deleteAction(editing)}>
                  Hapus
                </Button>
              )}
            </span>
            <span style={{ display: 'flex', gap: 8 }}>
              <Button onClick={close}>Batal</Button>
              <Button
                type="primary"
                icon={<Save size={16} />}
                loading={save.isPending}
                onClick={() => form.submit()}
              >
                Simpan
              </Button>
            </span>
          </div>
        }
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ type: 'branch' }}
          onFinish={(values) => save.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection title="Identitas gudang" description="Kode gudang harus unik.">
            <Form.Item
              name="name"
              label="Nama gudang"
              rules={[{ required: true, whitespace: true, message: 'Isi nama gudang.' }]}
            >
              <Input placeholder="Contoh: Gudang Utama" />
            </Form.Item>
            <Form.Item
              name="code"
              label="Kode gudang"
              rules={[{ required: true, whitespace: true, message: 'Isi kode gudang.' }]}
            >
              <Input placeholder="Contoh: GD-01" />
            </Form.Item>
            <Form.Item
              name="type"
              label="Tipe gudang"
              rules={[{ required: true, message: 'Pilih tipe gudang.' }]}
            >
              <Select
                options={[
                  { value: 'main', label: 'Gudang utama' },
                  { value: 'branch', label: 'Gudang cabang' },
                ]}
              />
            </Form.Item>
            <Form.Item name="location" label="Lokasi (opsional)">
              <Input placeholder="Kota atau area gudang" />
            </Form.Item>
            <div className="form-span-2">
              <Form.Item
                name="description"
                label="Deskripsi (opsional)"
                style={{ marginBottom: 0 }}
              >
                <Input.TextArea
                  rows={3}
                  maxLength={1000}
                  showCount
                  placeholder="Keterangan singkat tentang gudang ini"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>
    </>
  )
}
