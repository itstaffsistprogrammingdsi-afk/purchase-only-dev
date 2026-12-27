import { useMemo, useState } from 'react'
import { App, Button, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import dayjs, { type Dayjs } from 'dayjs'
import { Plus } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, usePage } from '@inertiajs/react'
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
import { countryName, countryOptions } from '@shared/countries'

type PurchaseBatchRow = {
  id: string
  batchNumber: string
  purchaseType: string
  country: string | null
  countries: string[] | null
  departureDate: string | null
  exchangeRate: string | null
  targetCbm: string
  grandTotalCbm: string
  createdAt: string
}

type BatchFormValues = {
  batchNumber: string
  purchaseType: 'import' | 'local'
  countries?: string[]
  departureDate?: Dayjs
  exchangeRate?: number
  targetCbm?: number
}

function visitedCountries(row: PurchaseBatchRow) {
  if (row.countries?.length) return row.countries
  return row.country ? [row.country] : []
}

export default function PurchaseBatchesPage() {
  const { message } = App.useApp()
  const page = usePage()
  const canManage = ['superadmin', 'procurement'].includes(page.props.user?.role ?? '')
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
        countries: values.countries?.length ? values.countries : undefined,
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
      const values = visitedCountries(row)
      return [row.batchNumber, row.purchaseType, ...values, ...values.map(countryName)].some(
        (value) =>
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
      countries: visitedCountries(row),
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
        'Batch pengiriman akan dihapus permanen. Batch yang sudah dipakai pembelian tidak dapat dihapus.',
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
      key: 'countries',
      width: 180,
      render: (_, row) => {
        const countries = visitedCountries(row)
        return countries.length > 0 ? (
          countries.map(countryName).join(', ')
        ) : (
          <span className="muted">-</span>
        )
      },
    },
    {
      title: 'Target volume (CBM)',
      dataIndex: 'targetCbm',
      key: 'targetCbm',
      align: 'right',
      width: 120,
      render: (value: string) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Total volume (CBM)',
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
              label: canManage ? 'Buka rincian pembelian' : 'Buka rincian & pengukuran',
              onClick: () => router.visit(`/purchase-batches/${row.id}`),
            },
            ...(canManage
              ? [
                  { key: 'edit', label: 'Ubah batch', onClick: () => openEdit(row) },
                  {
                    key: 'delete',
                    label: 'Hapus batch',
                    danger: true,
                    onClick: () => confirmDelete(row),
                  },
                ]
              : []),
          ]}
        />
      ),
    },
  ]

  return (
    <Page
      title="Batch Pengiriman"
      description={
        canManage
          ? 'Kelola kelompok pengiriman impor dan lokal. Batch yang sudah dipakai pembelian tidak bisa dihapus.'
          : 'Pilih batch untuk melihat rincian pembelian dan melakukan pengukuran gudang.'
      }
      actions={
        canManage ? (
          <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
            Tambah batch
          </Button>
        ) : undefined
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
              { value: 'import', label: 'Impor' },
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
        emptyTitle="Belum ada batch pengiriman"
        emptyDescription="Batch dipakai untuk mengelompokkan pembelian dalam satu keberangkatan."
        emptyAction={
          canManage ? (
            <Button type="primary" icon={<Plus size={16} />} onClick={openCreate}>
              Tambah batch pertama
            </Button>
          ) : undefined
        }
        mobileCard={(row) => (
          <>
            <div className="data-card__head">
              <div className="data-card__identity">
                <span className="data-card__eyebrow">Batch pengiriman</span>
                <span className="data-card__title">{row.batchNumber}</span>
              </div>
              <StatusTag status={row.purchaseType} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Negara</span>
                <span className="value">
                  {visitedCountries(row).map(countryName).join(', ') || '-'}
                </span>
              </div>
              <div className="data-card__row">
                <span className="label">Target / total volume (CBM)</span>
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
                    label: canManage ? 'Buka rincian pembelian' : 'Buka rincian & pengukuran',
                    onClick: () => router.visit(`/purchase-batches/${row.id}`),
                  },
                  ...(canManage
                    ? [
                        { key: 'edit', label: 'Ubah batch', onClick: () => openEdit(row) },
                        {
                          key: 'delete',
                          label: 'Hapus batch',
                          danger: true,
                          onClick: () => confirmDelete(row),
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </>
        )}
      />

      <Modal
        title={editing ? `Ubah batch ${editing.batchNumber}` : 'Tambah batch pengiriman'}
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
            description="Nomor batch menjadi identitas pengelompokan pembelian."
          >
            <Form.Item
              name="batchNumber"
              label="Nomor batch"
              rules={[{ required: true, message: 'Nomor batch wajib diisi.' }]}
            >
              <Input placeholder="Contoh: PB/2026/001" maxLength={100} />
            </Form.Item>
            <Form.Item
              name="purchaseType"
              label="Tipe pengiriman"
              rules={[{ required: true, message: 'Pilih tipe batch.' }]}
            >
              <Select
                options={[
                  { value: 'local', label: 'Lokal' },
                  { value: 'import', label: 'Impor' },
                ]}
              />
            </Form.Item>
          </FormSection>

          <FormSection
            title="Logistik"
            description="Tanggal dan kurs membantu tim menghitung nilai pembelian."
          >
            <Form.Item
              name="countries"
              label="Negara yang dikunjungi"
              extra={
                purchaseType === 'import'
                  ? 'Wajib untuk batch impor. Bisa pilih lebih dari satu negara.'
                  : 'Opsional untuk batch lokal.'
              }
              rules={[
                {
                  required: purchaseType === 'import',
                  message: 'Pilih minimal satu negara untuk batch impor.',
                },
              ]}
            >
              <Select
                mode="multiple"
                showSearch
                optionFilterProp="label"
                maxTagCount="responsive"
                placeholder="Pilih negara"
                options={countryOptions}
              />
            </Form.Item>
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
            <Form.Item name="targetCbm" label="Target volume (CBM, opsional)">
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
