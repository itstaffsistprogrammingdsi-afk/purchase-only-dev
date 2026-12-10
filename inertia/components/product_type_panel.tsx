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

export default function ProductTypePanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const { message } = App.useApp()
  const confirm = useConfirmAction()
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

  const deleteAction = (row: ProductTypeRow) =>
    confirm({
      title: `Hapus tipe ${row.name}?`,
      description: 'Tipe produk yang masih dipakai produk tidak bisa dihapus.',
      okText: 'Hapus tipe',
      danger: true,
      onConfirm: () => remove.mutate(row.id),
    })

  const columns: ColumnsType<ProductTypeRow> = [
    { title: 'Nama tipe', dataIndex: 'name', key: 'name' },
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      width: 140,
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
            label={`Aksi tipe ${row.name}`}
            items={[
              { key: 'edit', label: 'Ubah tipe', onClick: () => openEdit(row) },
              {
                key: 'delete',
                label: 'Hapus tipe',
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
        <span className="muted">{filtered.length} tipe produk</span>
        {canManage && (
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah tipe
          </Button>
        )}
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={types.isLoading}
        error={types.error as Error | null}
        onRetry={() => types.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada tipe produk"
        emptyDescription="Tipe membantu mengelompokkan produk di master data."
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
              Tambah tipe pertama
            </Button>
          ) : undefined
        }
        pageSize={15}
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Tipe produk</span>
                <span className="data-card__title">{row.name}</span>
                <span className="data-card__subtitle">{row.code ?? 'Tanpa kode'}</span>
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
                  label={`Aksi tipe ${row.name}`}
                  items={[
                    { key: 'edit', label: 'Ubah tipe', onClick: () => openEdit(row) },
                    {
                      key: 'delete',
                      label: 'Hapus tipe',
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
        title={editing ? 'Ubah tipe produk' : 'Tambah tipe produk'}
        open={open}
        onCancel={close}
        onOk={() => form.submit()}
        okText={editing ? 'Simpan perubahan' : 'Tambah tipe'}
        cancelText="Batal"
        confirmLoading={save.isPending}
        destroyOnHidden
        width={560}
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
          <FormSection title="Identitas tipe" description="Kode harus unik dan mudah dikenali.">
            <Form.Item
              name="name"
              label="Nama tipe"
              rules={[{ required: true, whitespace: true, message: 'Isi nama tipe.' }]}
            >
              <Input placeholder="Contoh: Bahan baku" />
            </Form.Item>
            <Form.Item
              name="code"
              label="Kode tipe"
              rules={[{ required: true, whitespace: true, message: 'Isi kode tipe.' }]}
            >
              <Input placeholder="Contoh: RAW" />
            </Form.Item>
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
                  placeholder="Keterangan singkat tentang tipe ini"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>
    </>
  )
}
