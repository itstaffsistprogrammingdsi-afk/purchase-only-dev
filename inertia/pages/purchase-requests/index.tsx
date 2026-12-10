import { useMemo, useState } from 'react'
import { App, Button, Form, Input, InputNumber, Modal, Select } from 'antd'
import { Plus } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import FormSection from '~/components/form_section'
import RowActions from '~/components/row_actions'
import StatusTag from '~/components/status_tag'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, formatDateTime } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'
import type { ColumnsType } from 'antd/es/table'
import { focusFirstError } from '~/lib/forms'

type PurchaseRequestRow = {
  id: string
  requestNumber: string
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  items?: { id: string; requestedQty: string; approvedQty: string; fulfilledQty: string }[]
}

type Option = { id: string; name: string; code?: string | null }

const manageRoles = ['superadmin', 'branch_warehouse_staff', 'main_warehouse_supervisor']
const approveRoles = ['superadmin', 'branch_warehouse_staff', 'main_warehouse_supervisor']

const statusOptions = [
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Diajukan' },
  { value: 'approved', label: 'Disetujui' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'fulfilled', label: 'Dipenuhi' },
]

export default function PurchaseRequestsPage() {
  const page = usePage()
  const role = page.props.user?.role ?? ''
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [rejecting, setRejecting] = useState<PurchaseRequestRow | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string | undefined>()
  const debouncedSearch = useDebouncedValue(search)
  const [form] = Form.useForm()
  const [rejectForm] = Form.useForm()

  const canManage = manageRoles.includes(role)
  const canApprove = approveRoles.includes(role)

  const requests = useQuery({
    queryKey: ['purchase-requests'],
    queryFn: () => apiGet<PurchaseRequestRow[]>('/api/purchase-requests'),
  })
  const warehouses = useQuery({
    queryKey: ['master', 'warehouses'],
    queryFn: () => apiGet<Option[]>('/api/master/warehouses'),
  })
  const divisions = useQuery({
    queryKey: ['master', 'divisions'],
    queryFn: () => apiGet<Option[]>('/api/master/divisions'),
  })
  const products = useQuery({
    queryKey: ['master', 'products'],
    queryFn: () => apiGet<Option[]>('/api/master/products'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase-requests'] })

  const create = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      apiSend('POST', '/api/purchase-requests', values),
    onSuccess: async () => {
      message.success('Purchase request dibuat')
      setCreateOpen(false)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const action = useMutation({
    mutationFn: ({ id, path, body }: { id: string; path: string; body?: unknown }) =>
      apiSend('POST', `/api/purchase-requests/${id}/${path}`, body ?? {}),
    onSuccess: async (_data, variables) => {
      const labels: Record<string, string> = {
        submit: 'Request diajukan',
        approve: 'Request disetujui',
        reject: 'Request ditolak',
        cancel: 'Request dibatalkan',
      }
      message.success(labels[variables.path] ?? 'Status diperbarui')
      setRejecting(null)
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/purchase-requests/${id}`),
    onSuccess: async () => {
      message.success('Purchase request dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (requests.data ?? []).filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false
      if (!needle) return true
      return [row.requestNumber, row.requester?.username, row.notes]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [requests.data, debouncedSearch, statusFilter])

  function runAction(row: PurchaseRequestRow, path: string) {
    if (path === 'submit') {
      confirm({
        title: `Ajukan ${row.requestNumber}?`,
        description:
          'Request akan masuk antrean persetujuan dan tidak bisa diedit sampai ditolak atau dibatalkan.',
        okText: 'Ajukan',
        onConfirm: () => action.mutate({ id: row.id, path }),
      })
      return
    }

    if (path === 'approve') {
      confirm({
        title: `Setujui ${row.requestNumber}?`,
        description: 'Request yang disetujui bisa dipenuhi dan tidak dapat dikembalikan ke draft.',
        okText: 'Setujui',
        onConfirm: () => action.mutate({ id: row.id, path }),
      })
      return
    }

    if (path === 'cancel') {
      confirm({
        title: `Batalkan ${row.requestNumber}?`,
        description:
          'Status request berubah menjadi dibatalkan. Request tidak bisa dilanjutkan sebelum dibuat ulang.',
        okText: 'Batalkan request',
        danger: true,
        onConfirm: () => action.mutate({ id: row.id, path }),
      })
      return
    }

    confirm({
      title: `Hapus ${row.requestNumber}?`,
      description:
        'Request beserta item dan riwayat statusnya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.',
      okText: 'Hapus permanen',
      danger: true,
      onConfirm: () => remove.mutate(row.id),
    })
  }

  function actionsFor(row: PurchaseRequestRow) {
    const items = []
    if (row.status === 'draft' && canManage) {
      items.push({ key: 'submit', label: 'Ajukan', onClick: () => runAction(row, 'submit') })
    }
    if (row.status === 'submitted' && canApprove) {
      items.push({ key: 'approve', label: 'Setujui', onClick: () => runAction(row, 'approve') })
      items.push({ key: 'reject', label: 'Tolak', onClick: () => setRejecting(row) })
    }
    if (['draft', 'submitted', 'approved'].includes(row.status) && canManage) {
      items.push({
        key: 'cancel',
        label: 'Batalkan',
        danger: true,
        onClick: () => runAction(row, 'cancel'),
      })
    }
    if (['draft', 'rejected', 'cancelled'].includes(row.status) && canManage) {
      items.push({
        key: 'delete',
        label: 'Hapus',
        danger: true,
        onClick: () => runAction(row, 'delete'),
      })
    }
    return items
  }

  const columns: ColumnsType<PurchaseRequestRow> = [
    {
      title: 'Nomor',
      dataIndex: 'requestNumber',
      key: 'requestNumber',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: 'Pemohon',
      key: 'requester',
      render: (_, row) => row.requester?.username ?? '-',
    },
    {
      title: 'Item',
      key: 'items',
      align: 'right',
      width: 80,
      render: (_, row) => <span className="tabular">{row.items?.length ?? 0}</span>,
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
      render: (_, row) => (
        <RowActions items={actionsFor(row)} label={`Aksi ${row.requestNumber}`} />
      ),
    },
  ]

  return (
    <Page
      title="Purchase request"
      description="Ajukan kebutuhan, setujui, lalu pantau status pemenuhannya."
      actions={
        canManage ? (
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
            Buat request
          </Button>
        ) : undefined
      }
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nomor, pemohon, atau catatan"
        activeCount={(search ? 1 : 0) + (statusFilter ? 1 : 0)}
        onReset={() => setStatusFilter(undefined)}
        filters={
          <Select
            allowClear
            placeholder="Semua status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusOptions}
            style={{ width: 180 }}
            aria-label="Filter status purchase request"
          />
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={requests.isLoading}
        error={requests.error as Error | null}
        onRetry={() => requests.refetch()}
        isFiltered={Boolean(search.trim() || statusFilter)}
        emptyTitle="Belum ada purchase request"
        emptyDescription={
          canManage
            ? 'Mulai dengan membuat request pertama untuk kebutuhan gudang atau divisi.'
            : 'Request yang masuk akan tampil di sini setelah dibuat oleh pemohon.'
        }
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
              Buat request pertama
            </Button>
          ) : undefined
        }
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Purchase request</span>
                <span className="data-card__title">{row.requestNumber}</span>
              </div>
              <StatusTag status={row.status} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Pemohon</span>
                <span className="value">{row.requester?.username ?? '-'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Item</span>
                <span className="value">{row.items?.length ?? 0} item</span>
              </div>
              <div className="data-card__row">
                <span className="label">Dibuat</span>
                <span className="value">{formatDateTime(row.createdAt)}</span>
              </div>
            </div>
            <div className="data-card__actions">
              <RowActions items={actionsFor(row)} label={`Aksi ${row.requestNumber}`} />
            </div>
          </>
        )}
      />

      <Modal
        title="Buat purchase request"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => form.submit()}
        okText="Buat request"
        cancelText="Batal"
        confirmLoading={create.isPending}
        destroyOnHidden
        width={680}
        className="app-modal"
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) =>
            create.mutate({
              requesterWarehouseId: values.requesterWarehouseId,
              sourceWarehouseId: values.sourceWarehouseId,
              requesterDivisionId: values.requesterDivisionId,
              notes: values.notes,
              items: [{ productId: values.productId, requestedQty: values.requestedQty }],
            })
          }
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection
            title="Rute permintaan"
            description="Tentukan gudang pemohon dan gudang asal barang."
          >
            <Form.Item
              name="requesterWarehouseId"
              label="Gudang pemohon"
              rules={[{ required: true, message: 'Pilih gudang pemohon.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Pilih gudang pemohon"
                options={(warehouses.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="sourceWarehouseId"
              label="Gudang sumber"
              rules={[{ required: true, message: 'Pilih gudang sumber barang.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Pilih gudang sumber"
                options={(warehouses.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
              />
            </Form.Item>
          </FormSection>

          <FormSection
            title="Kebutuhan"
            description="Satu request berisi satu produk. Buat request terpisah untuk produk lain."
          >
            <Form.Item
              name="requesterDivisionId"
              label="Divisi pemohon"
              rules={[{ required: true, message: 'Pilih divisi pemohon.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Pilih divisi"
                options={(divisions.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="productId"
              label="Produk"
              rules={[{ required: true, message: 'Pilih produk yang diminta.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Cari produk"
                options={(products.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="requestedQty"
              label="Jumlah diminta"
              rules={[{ required: true, message: 'Isi jumlah yang diminta.' }]}
            >
              <InputNumber
                min={1}
                precision={0}
                inputMode="numeric"
                placeholder="Contoh: 12"
                style={{ width: '100%' }}
              />
            </Form.Item>
            <div className="form-span-2">
              <Form.Item name="notes" label="Catatan (opsional)" style={{ marginBottom: 0 }}>
                <Input.TextArea
                  rows={3}
                  maxLength={500}
                  showCount
                  placeholder="Kebutuhan, tenggat, atau konteks tambahan"
                />
              </Form.Item>
            </div>
          </FormSection>
        </Form>
      </Modal>

      <Modal
        title={rejecting ? `Tolak ${rejecting.requestNumber}` : 'Tolak request'}
        open={Boolean(rejecting)}
        onCancel={() => setRejecting(null)}
        onOk={() => rejectForm.submit()}
        okText="Tolak request"
        cancelText="Batal"
        okButtonProps={{ danger: true }}
        confirmLoading={action.isPending}
        destroyOnHidden
        className="app-modal"
      >
        <p className="muted" style={{ marginBottom: 16 }}>
          Sertakan alasan yang bisa dibaca pemohon. Status request akan berubah menjadi ditolak.
        </p>
        <Form
          form={rejectForm}
          layout="vertical"
          onFinish={(values) => {
            if (!rejecting) return
            action.mutate({
              id: rejecting.id,
              path: 'reject',
              body: { notes: values.notes },
            })
          }}
        >
          <Form.Item
            name="notes"
            label="Alasan penolakan"
            rules={[{ required: true, message: 'Isi alasan penolakan.' }]}
          >
            <Input.TextArea rows={4} placeholder="Contoh: stok sumber tidak mencukupi" />
          </Form.Item>
        </Form>
      </Modal>
    </Page>
  )
}

PurchaseRequestsPage.layout = [AppLayout]
