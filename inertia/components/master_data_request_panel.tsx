import { useMemo, useState } from 'react'
import { App, Button, Form, Input, Modal, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Plus } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { usePage } from '@inertiajs/react'
import DataTable from '~/components/data_table'
import FormSection from '~/components/form_section'
import RowActions from '~/components/row_actions'
import StatusTag from '~/components/status_tag'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, formatDateTime } from '~/lib/api'
import { focusFirstError } from '~/lib/forms'

type MasterDataRequestRow = {
  id: string
  requestType: 'product' | 'supplier'
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  payload: Record<string, unknown>
}

type Option = { id: string; name: string; code?: string | null }

const reviewRoles = ['superadmin', 'main_warehouse_supervisor']

export default function MasterDataRequestPanel({ search = '' }: { search?: string }) {
  const page = usePage()
  const role = page.props.user?.role ?? ''
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [rejecting, setRejecting] = useState<MasterDataRequestRow | null>(null)
  const [fulfilling, setFulfilling] = useState<MasterDataRequestRow | null>(null)
  const [form] = Form.useForm()
  const [rejectForm] = Form.useForm()
  const [fulfillForm] = Form.useForm()

  const canReview = reviewRoles.includes(role)

  const requests = useQuery({
    queryKey: ['master-data-requests'],
    queryFn: () => apiGet<MasterDataRequestRow[]>('/api/master-data-requests'),
  })
  const products = useQuery({
    queryKey: ['master', 'products'],
    queryFn: () => apiGet<Option[]>('/api/master/products'),
  })
  const suppliers = useQuery({
    queryKey: ['master', 'suppliers'],
    queryFn: () => apiGet<Option[]>('/api/master/suppliers'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['master-data-requests'] })

  const create = useMutation({
    mutationFn: (values: { requestType: 'product' | 'supplier'; name: string; notes?: string }) =>
      apiSend('POST', '/api/master-data-requests', {
        requestType: values.requestType,
        payload: { name: values.name },
        notes: values.notes,
      }),
    onSuccess: async () => {
      message.success('Pengajuan master data dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) =>
      apiSend('POST', `/api/master-data-requests/${id}/${path}`, body ?? {}),
    onSuccess: async (_data, variables) => {
      const labels: Record<string, string> = {
        approve: 'Pengajuan disetujui',
        reject: 'Pengajuan ditolak',
        fulfill: 'Pengajuan dipenuhi',
      }
      message.success(labels[variables.path] ?? 'Status diperbarui')
      setRejecting(null)
      setFulfilling(null)
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const rows = requests.data ?? []
    if (!needle) return rows
    return rows.filter((row) =>
      [row.requestType, row.payload?.name, row.requester?.username, row.status]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    )
  }, [requests.data, search])

  function typeLabel(type: string) {
    return type === 'supplier' ? 'Supplier' : 'Produk'
  }

  function actionsFor(row: MasterDataRequestRow) {
    if (!canReview) return []
    const items = []
    if (row.status === 'submitted') {
      items.push({
        key: 'approve',
        label: 'Setujui pengajuan',
        onClick: () =>
          confirm({
            title: `Setujui pengajuan ${String(row.payload?.name ?? '')}?`,
            description: 'Pengajuan yang disetujui bisa dipenuhi ke master data resmi.',
            okText: 'Setujui',
            onConfirm: () => action.mutate({ id: row.id, path: 'approve' }),
          }),
      })
      items.push({ key: 'reject', label: 'Tolak pengajuan', onClick: () => setRejecting(row) })
    }
    if (['submitted', 'approved'].includes(row.status)) {
      items.push({ key: 'fulfill', label: 'Penuhi pengajuan', onClick: () => setFulfilling(row) })
    }
    return items
  }

  const columns: ColumnsType<MasterDataRequestRow> = [
    {
      title: 'Tipe',
      dataIndex: 'requestType',
      key: 'requestType',
      width: 110,
      render: (value: string) => <StatusTag status={value} />,
    },
    {
      title: 'Nama diusulkan',
      key: 'name',
      render: (_, row) => (
        <span style={{ fontWeight: 500 }}>{String(row.payload?.name ?? '—')}</span>
      ),
    },
    {
      title: 'Pemohon',
      key: 'requester',
      width: 150,
      render: (_, row) => row.requester?.username ?? '—',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: 'Dibuat',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 170,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
    {
      title: 'Aksi',
      key: 'actions',
      width: 64,
      align: 'right',
      render: (_, row) => <RowActions items={actionsFor(row)} label="Aksi pengajuan" />,
    },
  ]

  const fulfillOptions =
    fulfilling?.requestType === 'supplier' ? (suppliers.data ?? []) : (products.data ?? [])

  return (
    <>
      <div className="panel-toolbar">
        <span className="muted">{filtered.length} pengajuan</span>
        <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
          Ajukan master data
        </Button>
      </div>

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={requests.isLoading}
        error={requests.error as Error | null}
        onRetry={() => requests.refetch()}
        isFiltered={Boolean(search.trim())}
        emptyTitle="Belum ada pengajuan master data"
        emptyDescription="Ajukan produk atau supplier baru untuk ditinjau sebelum masuk ke master data resmi."
        emptyAction={
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
            Buat pengajuan pertama
          </Button>
        }
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Pengajuan master data</span>
                <span className="data-card__title">{String(row.payload?.name ?? '—')}</span>
                <span className="data-card__subtitle">{typeLabel(row.requestType)}</span>
              </div>
              <StatusTag status={row.status} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Pemohon</span>
                <span className="value">{row.requester?.username ?? '—'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Dibuat</span>
                <span className="value">{formatDateTime(row.createdAt)}</span>
              </div>
            </div>
            {actionsFor(row).length > 0 && (
              <div className="data-card__actions">
                <RowActions items={actionsFor(row)} label="Aksi pengajuan" />
              </div>
            )}
          </>
        )}
      />

      <Modal
        title="Ajukan master data"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        okText="Kirim pengajuan"
        cancelText="Batal"
        confirmLoading={create.isPending}
        destroyOnHidden
        width={560}
        className="app-modal"
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => create.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection
            title="Data yang diajukan"
            description="Pengajuan akan ditinjau sebelum dipetakan ke master data resmi."
          >
            <Form.Item
              name="requestType"
              label="Tipe data"
              rules={[{ required: true, message: 'Pilih tipe data.' }]}
            >
              <Select
                options={[
                  { value: 'product', label: 'Produk' },
                  { value: 'supplier', label: 'Supplier' },
                ]}
              />
            </Form.Item>
            <Form.Item
              name="name"
              label="Nama yang diusulkan"
              rules={[{ required: true, whitespace: true, message: 'Isi nama yang diusulkan.' }]}
            >
              <Input placeholder="Nama produk atau supplier" />
            </Form.Item>
            <div className="form-span-2">
              <Form.Item name="notes" label="Catatan (opsional)" style={{ marginBottom: 0 }}>
                <Input.TextArea
                  rows={3}
                  maxLength={500}
                  showCount
                  placeholder="Alasan pengajuan atau referensi pendukung"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>

      <Modal
        title={`Tolak ${String(rejecting?.payload?.name ?? 'pengajuan')}`}
        open={Boolean(rejecting)}
        onCancel={() => setRejecting(null)}
        onOk={() => rejectForm.submit()}
        okText="Tolak pengajuan"
        cancelText="Batal"
        okButtonProps={{ danger: true }}
        confirmLoading={action.isPending}
        destroyOnHidden
        className="app-modal"
      >
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={(values) => {
            if (!rejecting) return
            action.mutate({ id: rejecting.id, path: 'reject', body: { notes: values.notes } })
          }}
        >
          <Form.Item
            name="notes"
            label="Alasan penolakan"
            rules={[{ required: true, message: 'Isi alasan penolakan.' }]}
          >
            <Input.TextArea rows={4} placeholder="Contoh: data belum lengkap" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        title={`Penuhi ${String(fulfilling?.payload?.name ?? 'pengajuan')}`}
        open={Boolean(fulfilling)}
        onCancel={() => setFulfilling(null)}
        onOk={() => fulfillForm.submit()}
        okText="Penuhi pengajuan"
        cancelText="Batal"
        confirmLoading={action.isPending}
        destroyOnHidden
        className="app-modal"
      >
        <p className="muted" style={{ marginBottom: 16 }}>
          Pilih record master data resmi yang menjadi hasil pengajuan ini.
        </p>
        <Form
          form={fulfillForm}
          layout="vertical"
          onFinish={(values) => {
            if (!fulfilling) return
            action.mutate({
              id: fulfilling.id,
              path: 'fulfill',
              body: { resolvedMasterId: values.resolvedMasterId },
            })
          }}
        >
          <Form.Item
            name="resolvedMasterId"
            label={`Pilih ${fulfilling?.requestType === 'supplier' ? 'supplier' : 'produk'} resmi`}
            rules={[{ required: true, message: 'Pilih data master yang sesuai.' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Cari data master"
              options={fulfillOptions.map((row) => ({
                value: row.id,
                label: `${row.name} (${row.code ?? '-'})`,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
