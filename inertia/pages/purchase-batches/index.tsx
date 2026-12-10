import { useMemo, useState } from 'react'
import { App, Button, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs, { type Dayjs } from 'dayjs'
import { Plus } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import FormSection from '~/components/form_section'
import RowActions from '~/components/row_actions'
import StatusTag from '~/components/status_tag'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, formatDateTime, formatQuantity } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'
import { focusFirstError } from '~/lib/forms'

type PurchaseBatchRow = {
  id: string
  batchNumber: string
  purchaseType: string
  country: string | null
  departureDate: string | null
  exchangeRate: string | null
  targetCbm: string
  grandTotalCbm: string
  createdAt: string
}

type BatchFormValues = {
  batchNumber?: string
  purchaseType: 'import' | 'local'
  country?: string
  departureDate?: Dayjs
  exchangeRate?: number
  targetCbm?: number
}

export default function PurchaseBatchesPage() {
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<PurchaseBatchRow | null>(null)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<string | undefined>()
  const debouncedSearch = useDebouncedValue(search)
  const [form] = Form.useForm<BatchFormValues>()
  const purchaseType = Form.useWatch('purchaseType', form)

  const batches = useQuery({
    queryKey: ['purchase-batches'],
    queryFn: () => apiGet<PurchaseBatchRow[]>('/api/purchase-batches'),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase-batches'] })

  const save = useMutation({
    mutationFn: (values: BatchFormValues) => {
      const payload = {
        ...values,
        departureDate: values.departureDate?.format('YYYY-MM-DD'),
      }
      return editing
        ? apiSend('PUT', `/api/purchase-batches/${editing.id}`, payload)
        : apiSend('POST', '/api/purchase-batches', payload)
    },
    onSuccess: async () => {
      message.success(editing ? 'Batch diperbarui' : 'Batch dibuat')
      setOpen(false)
      setEditing(null)
      form.resetFields()
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const remove = useMutation({
    mutationFn: (id: string) => apiSend('DELETE', `/api/purchase-batches/${id}`),
    onSuccess: async () => {
      message.success('Batch dihapus')
      await refresh()
    },
    onError: (error: Error) => message.error(error.message),
  })

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (batches.data ?? []).filter((row) => {
      if (typeFilter && row.purchaseType !== typeFilter) return false
      if (!needle) return true
      return [row.batchNumber, row.country, row.purchaseType].some((value) =>
        String(value ?? '')
          .toLowerCase()
          .includes(needle)
      )
    })
  }, [batches.data, debouncedSearch, typeFilter])

  function openCreate() {
    setEditing(null)
    form.resetFields()
    form.setFieldsValue({ purchaseType: 'local', targetCbm: 0 })
    setOpen(true)
  }

  function openEdit(row: PurchaseBatchRow) {
    setEditing(row)
    form.setFieldsValue({
      batchNumber: row.batchNumber,
      purchaseType: row.purchaseType as 'import' | 'local',
      country: row.country ?? undefined,
      departureDate: row.departureDate ? dayjs(row.departureDate) : undefined,
      exchangeRate: row.exchangeRate ? Number(row.exchangeRate) : undefined,
      targetCbm: Number(row.targetCbm),
    })
    setOpen(true)
  }

  function confirmDelete(row: PurchaseBatchRow) {
    confirm({
      title: `Hapus batch ${row.batchNumber}?`,
      description:
        'Batch dan row purchases compatibility dengan ID yang sama akan dihapus permanen. Batch yang sudah dipakai pembelian atau detail akan ditolak sistem.',
      okText: 'Hapus batch',
      danger: true,
      onConfirm: () => remove.mutate(row.id),
    })
  }

  const columns: ColumnsType<PurchaseBatchRow> = [
    {
      title: 'Batch',
      dataIndex: 'batchNumber',
      key: 'batchNumber',
      render: (value: string) => <span style={{ fontWeight: 500 }}>{value}</span>,
    },
    {
      title: 'Tipe',
      dataIndex: 'purchaseType',
      key: 'purchaseType',
      width: 110,
      render: (value: string) => <StatusTag status={value} />,
    },
    {
      title: 'Negara',
      dataIndex: 'country',
      key: 'country',
      width: 100,
      render: (value) => value ?? <span className="muted">—</span>,
    },
    {
      title: 'Target CBM',
      dataIndex: 'targetCbm',
      key: 'targetCbm',
      align: 'right',
      width: 120,
      render: (value: string) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Total CBM',
      dataIndex: 'grandTotalCbm',
      key: 'grandTotalCbm',
      align: 'right',
      width: 120,
      render: (value: string) => <span className="tabular">{formatQuantity(value)}</span>,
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
        <RowActions
          label={`Aksi batch ${row.batchNumber}`}
          items={[
            {
              key: 'detail',
              label: 'Buka detail purchase',
              onClick: () => router.visit(`/purchase-batches/${row.id}`),
            },
            { key: 'edit', label: 'Ubah batch', onClick: () => openEdit(row) },
            {
              key: 'delete',
              label: 'Hapus batch',
              danger: true,
              onClick: () => confirmDelete(row),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <Page
      title="Purchase batch"
      description="Kelola keberangkatan import dan lokal. Batch yang sudah dipakai pembelian tidak bisa dihapus."
      actions={
        <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
          Tambah batch
        </Button>
      }
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nomor batch atau negara"
        activeCount={(search ? 1 : 0) + (typeFilter ? 1 : 0)}
        onReset={() => setTypeFilter(undefined)}
        filters={
          <Select
            allowClear
            placeholder="Semua tipe"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: 'import', label: 'Import' },
              { value: 'local', label: 'Lokal' },
            ]}
            style={{ width: 160 }}
            aria-label="Filter tipe batch"
          />
        }
      />

      <DataTable
        rows={filtered}
        columns={columns}
        rowKey="id"
        loading={batches.isLoading}
        error={batches.error as Error | null}
        onRetry={() => batches.refetch()}
        isFiltered={Boolean(search.trim() || typeFilter)}
        emptyTitle="Belum ada purchase batch"
        emptyDescription="Batch dipakai untuk mengelompokkan pembelian dalam satu keberangkatan."
        emptyAction={
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah batch pertama
          </Button>
        }
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Purchase batch</span>
                <span className="data-card__title">{row.batchNumber}</span>
              </div>
              <StatusTag status={row.purchaseType} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Negara</span>
                <span className="value">{row.country ?? '—'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Target / total CBM</span>
                <span className="value">
                  {formatQuantity(row.targetCbm)} / {formatQuantity(row.grandTotalCbm)}
                </span>
              </div>
              <div className="data-card__row">
                <span className="label">Dibuat</span>
                <span className="value">{formatDateTime(row.createdAt)}</span>
              </div>
            </div>
            <div className="data-card__actions">
              <RowActions
                label={`Aksi batch ${row.batchNumber}`}
                items={[
                  {
                    key: 'detail',
                    label: 'Buka detail purchase',
                    onClick: () => router.visit(`/purchase-batches/${row.id}`),
                  },
                  { key: 'edit', label: 'Ubah batch', onClick: () => openEdit(row) },
                  {
                    key: 'delete',
                    label: 'Hapus batch',
                    danger: true,
                    onClick: () => confirmDelete(row),
                  },
                ]}
              />
            </div>
          </>
        )}
      />

      <Modal
        title={editing ? `Ubah batch ${editing.batchNumber}` : 'Tambah purchase batch'}
        open={open}
        onCancel={() => {
          setOpen(false)
          setEditing(null)
        }}
        onOk={() => form.submit()}
        okText={editing ? 'Simpan perubahan' : 'Buat batch'}
        cancelText="Batal"
        confirmLoading={save.isPending}
        destroyOnHidden
        width={640}
        className="app-modal"
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => save.mutate(values)}
          onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
        >
          <FormSection
            title="Identitas batch"
            description="Nomor batch boleh dikosongkan agar dibuat otomatis oleh sistem."
          >
            <Form.Item name="batchNumber" label="Nomor batch (opsional)">
              <Input placeholder="Kosongkan untuk otomatis" maxLength={100} />
            </Form.Item>
            <Form.Item
              name="purchaseType"
              label="Tipe batch"
              rules={[{ required: true, message: 'Pilih tipe batch.' }]}
            >
              <Select
                options={[
                  { value: 'local', label: 'Lokal' },
                  { value: 'import', label: 'Import' },
                ]}
              />
            </Form.Item>
          </FormSection>

          <FormSection
            title="Logistik"
            description="Tanggal dan kurs membantu tim menghitung nilai pembelian."
          >
            {purchaseType === 'import' && (
              <Form.Item
                name="country"
                label="Negara asal"
                rules={[
                  { required: true, message: 'Isi kode negara untuk batch import.' },
                  { len: 3, message: 'Gunakan kode ISO alpha-3, misalnya CHN.' },
                ]}
              >
                <Input maxLength={3} placeholder="CHN" />
              </Form.Item>
            )}
            <Form.Item name="departureDate" label="Tanggal keberangkatan (opsional)">
              <DatePicker
                format="DD MMM YYYY"
                placeholder="Pilih tanggal"
                style={{ width: '100%' }}
              />
            </Form.Item>
            <Form.Item
              name="exchangeRate"
              label="Kurs (opsional)"
              extra="Kosongkan bila pembelian memakai rupiah."
            >
              <InputNumber
                min={0}
                precision={4}
                decimalSeparator=","
                placeholder="Contoh: 15800"
                style={{ width: '100%' }}
              />
            </Form.Item>
            <Form.Item name="targetCbm" label="Target CBM (opsional)">
              <InputNumber
                min={0}
                precision={3}
                decimalSeparator=","
                placeholder="Contoh: 12,5"
                style={{ width: '100%' }}
              />
            </Form.Item>
          </FormSection>
        </Form>
      </Modal>
    </Page>
  )
}

PurchaseBatchesPage.layout = [AppLayout]
