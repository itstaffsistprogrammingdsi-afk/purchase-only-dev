import { useEffect, useMemo, useState } from 'react'
import { App, Button, Form, Input, Modal } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus, Save } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { usePage } from '@inertiajs/react'
import DataTable from '~/components/data_table'
import FormSection from '~/components/form_section'
import RowActions from '~/components/row_actions'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend } from '~/lib/api'
import { focusFirstError } from '~/lib/forms'

type UnitRow = {
  id: string
  name: string
  description: string | null
}

type UnitFormValues = {
  name: string
  description?: string
}

export default function UnitPanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const { message } = App.useApp()
  const confirm = useConfirmAction()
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
      message.success(editing ? 'Satuan diperbarui' : 'Satuan ditambahkan')
      close()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/master/units/${id}`),
    onSuccess: async () => {
      message.success('Satuan dihapus')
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

  const deleteAction = (row: UnitRow) =>
    confirm({
      title: `Hapus satuan ${row.name}?`,
      description: 'Satuan yang masih dipakai produk tidak bisa dihapus.',
      okText: 'Hapus satuan',
      danger: true,
      onConfirm: () => remove.mutate(row.id),
    })

  const columns: ColumnsType<UnitRow> = [
    { title: 'Nama satuan', dataIndex: 'name', key: 'name' },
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
            label={`Aksi satuan ${row.name}`}
            items={[
              { key: 'edit', label: 'Ubah satuan', onClick: () => openEdit(row) },
              {
                key: 'delete',
                label: 'Hapus satuan',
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
        <span className="muted">{filtered.length} satuan</span>
        {canManage && (
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah satuan
          </Button>
        )}
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={units.isLoading}
        error={units.error as Error | null}
        onRetry={() => units.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada satuan"
        emptyDescription="Satuan dipakai produk untuk menunjukkan unit stok."
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
              Tambah satuan pertama
            </Button>
          ) : undefined
        }
        pageSize={15}
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Satuan produk</span>
                <span className="data-card__title">{row.name}</span>
              </div>
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Deskripsi</span>
                <span className="value">{row.description ?? '—'}</span>
              </div>
            </div>
            {canManage && (
              <div className="data-card__actions">
                <RowActions
                  label={`Aksi satuan ${row.name}`}
                  items={[
                    { key: 'edit', label: 'Ubah satuan', onClick: () => openEdit(row) },
                    {
                      key: 'delete',
                      label: 'Hapus satuan',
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
        title={editing ? 'Ubah satuan produk' : 'Tambah satuan produk'}
        open={open}
        onCancel={close}
        onOk={() => form.submit()}
        okText={editing ? 'Simpan perubahan' : 'Tambah satuan'}
        cancelText="Batal"
        confirmLoading={save.isPending}
        destroyOnHidden
        width={520}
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
          onFinish={(values) => save.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection title="Identitas satuan" description="Nama satuan harus unik.">
            <div className="form-span-2">
              <Form.Item
                name="name"
                label="Nama satuan"
                rules={[{ required: true, whitespace: true, message: 'Isi nama satuan.' }]}
              >
                <Input placeholder="Contoh: Pcs, Box, Kg" />
              </Form.Item>
            </div>
            <div className="form-span-2">
              <Form.Item
                name="description"
                label="Deskripsi (opsional)"
                style={{ marginBottom: 0 }}
              >
                <Input.TextArea
                  rows={3}
                  maxLength={500}
                  showCount
                  placeholder="Keterangan singkat tentang satuan ini"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>
    </>
  )
}
