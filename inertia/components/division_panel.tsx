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

export default function DivisionPanel({ search }: { search: string }) {
  const page = usePage()
  const canManage = page.props.user?.role === 'superadmin'
  const { message } = App.useApp()
  const confirm = useConfirmAction()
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
    { title: 'Nama divisi', dataIndex: 'name', key: 'name' },
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value ?? '-',
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 64,
      align: 'right',
      render: (_, row) =>
        canManage ? (
          <RowActions
            label={`Aksi divisi ${row.name}`}
            items={[
              { key: 'edit', label: 'Ubah divisi', onClick: () => openEdit(row) },
              {
                key: 'delete',
                label: 'Hapus divisi',
                danger: true,
                onClick: () =>
                  confirm({
                    title: `Hapus divisi ${row.name}?`,
                    description:
                      'Divisi yang masih dipakai permintaan pembelian, rincian, atau barang pembelian tidak bisa dihapus.',
                    okText: 'Hapus divisi',
                    danger: true,
                    onConfirm: () => remove.mutate(row.id),
                  }),
              },
            ]}
          />
        ) : (
          <span className="muted">-</span>
        ),
    },
  ]

  return (
    <>
      <div className="panel-toolbar">
        <span className="muted">{filtered.length} divisi</span>
        {canManage && (
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah divisi
          </Button>
        )}
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={divisions.isLoading}
        error={divisions.error as Error | null}
        onRetry={() => divisions.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada divisi"
        emptyDescription="Divisi dipakai sebagai tujuan permintaan pembelian dan rincian pembelian."
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
              Tambah divisi pertama
            </Button>
          ) : undefined
        }
        pageSize={15}
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Divisi</span>
                <span className="data-card__title">{row.name}</span>
                <span className="data-card__subtitle">{row.code ?? 'Tanpa kode'}</span>
              </div>
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Deskripsi</span>
                <span className="value">{row.description ?? '-'}</span>
              </div>
            </div>
            {canManage && (
              <div className="data-card__actions">
                <RowActions
                  label={`Aksi divisi ${row.name}`}
                  items={[
                    { key: 'edit', label: 'Ubah divisi', onClick: () => openEdit(row) },
                    {
                      key: 'delete',
                      label: 'Hapus divisi',
                      danger: true,
                      onClick: () =>
                        confirm({
                          title: `Hapus divisi ${row.name}?`,
                          description:
                            'Divisi yang masih dipakai permintaan pembelian, rincian, atau barang pembelian tidak bisa dihapus.',
                          okText: 'Hapus divisi',
                          danger: true,
                          onConfirm: () => remove.mutate(row.id),
                        }),
                    },
                  ]}
                />
              </div>
            )}
          </>
        )}
      />

      <Modal
        title={editing ? 'Ubah divisi' : 'Tambah divisi'}
        open={open}
        onCancel={close}
        onOk={() => form.submit()}
        okText={editing ? 'Simpan perubahan' : 'Tambah divisi'}
        cancelText="Batal"
        confirmLoading={save.isPending}
        destroyOnHidden
        width={560}
        className="app-modal"
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span>
              {editing && (
                <Button
                  danger
                  onClick={() =>
                    confirm({
                      title: `Hapus divisi ${editing.name}?`,
                      description:
                        'Divisi yang masih dipakai permintaan pembelian, rincian, atau barang pembelian tidak bisa dihapus.',
                      okText: 'Hapus divisi',
                      danger: true,
                      onConfirm: () => remove.mutate(editing.id),
                    })
                  }
                >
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
          <FormSection title="Identitas divisi" description="Kode harus unik dan mudah dikenali.">
            <Form.Item
              name="name"
              label="Nama divisi"
              rules={[{ required: true, whitespace: true, message: 'Isi nama divisi.' }]}
            >
              <Input placeholder="Contoh: Procurement" />
            </Form.Item>
            <Form.Item
              name="code"
              label="Kode divisi"
              rules={[{ required: true, whitespace: true, message: 'Isi kode divisi.' }]}
            >
              <Input placeholder="Contoh: PROC" />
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
                  placeholder="Keterangan singkat tentang divisi ini"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>
    </>
  )
}
