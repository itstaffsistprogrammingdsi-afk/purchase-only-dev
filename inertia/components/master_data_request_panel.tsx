import { useMemo, useState } from 'react'
import { App, Button, Form, Input, InputNumber, Modal, Select, Space } from 'antd'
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
import PhotoMeasureAnalyzer from '~/components/photo_measure_analyzer'
import { cbmFromDimensionsMm, dimensionsCmFromMm } from '@shared/measure/photo_analysis'

type MasterDataRequestRow = {
  id: string
  requestType: 'product' | 'supplier'
  status: string
  notes: string | null
  createdAt: string
  requester?: { username: string } | null
  payload: Record<string, unknown>
  source?: string | null
  photos?: { id: string; side: string }[]
}

type Option = { id: string; name: string; code?: string | null }

const shapeOptions = [
  { value: 'box', label: 'Kotak / balok' },
  { value: 'cylinder', label: 'Tabung' },
  { value: 'sphere', label: 'Bola' },
  { value: 'irregular', label: 'Tidak beraturan' },
]

const reviewRoles = ['superadmin', 'main_warehouse_supervisor']

const shapeShortLabels: Record<string, string> = {
  box: 'Kotak',
  cylinder: 'Tabung',
  sphere: 'Bola',
  irregular: 'Tidak beraturan',
}

const photoSideLabels: Record<string, string> = {
  front: 'Depan',
  back: 'Belakang',
  left: 'Kiri',
  right: 'Kanan',
  top: 'Atas',
  bottom: 'Bawah',
  ruler: 'Penggaris',
  documentation: 'Dokumentasi',
}

function payloadNumber(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function shapeFromPayload(payload: Record<string, unknown>) {
  if (
    typeof payload.shape === 'string' &&
    shapeOptions.some((row) => row.value === payload.shape)
  ) {
    return payload.shape
  }
  const diameter = payloadNumber(payload.diameterMm)
  const length = payloadNumber(payload.lengthMm)
  const width = payloadNumber(payload.widthMm)
  const height = payloadNumber(payload.heightMm)
  if (diameter > 0 && length <= 0 && width <= 0) {
    return height > 0 ? 'cylinder' : 'sphere'
  }
  return 'box'
}

function payloadPositive(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

function requestDisplayName(row: MasterDataRequestRow) {
  return String(row.payload?.productName ?? row.payload?.name ?? '-')
}

function payloadMeasurementSummary(payload: Record<string, unknown>) {
  if (
    payload.kind !== 'dimension_update' &&
    payloadPositive(payload.lengthMm) === undefined &&
    payloadPositive(payload.diameterMm) === undefined
  ) {
    return null
  }
  const shape = shapeFromPayload(payload)
  const cm = (value: unknown) => {
    const parsed = Number(value ?? 0)
    if (!Number.isFinite(parsed) || parsed <= 0) return null
    return String(Math.round((parsed / 10) * 100) / 100).replace('.', ',')
  }
  const length = cm(payload.lengthMm)
  const width = cm(payload.widthMm)
  const height = cm(payload.heightMm)
  const diameter = cm(payload.diameterMm)
  let dims = ''
  if (shape === 'sphere') {
    dims = diameter ? `⌀ ${diameter} cm` : ''
  } else if (shape === 'cylinder') {
    dims = diameter && height ? `⌀ ${diameter} × ${height} cm` : ''
  } else if (length && width && height) {
    dims = `${length} × ${width} × ${height} cm`
  }
  if (!dims) return null
  return `${shapeShortLabels[shape] ?? shape} · ${dims}`
}

export default function MasterDataRequestPanel({ search = '' }: { search?: string }) {
  const page = usePage()
  const role = page.props.user?.role ?? ''
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [rejecting, setRejecting] = useState<MasterDataRequestRow | null>(null)
  const [fulfilling, setFulfilling] = useState<MasterDataRequestRow | null>(null)
  const [creatingProduct, setCreatingProduct] = useState<MasterDataRequestRow | null>(null)
  const [form] = Form.useForm()
  const [rejectForm] = Form.useForm()
  const [fulfillForm] = Form.useForm()
  const [productForm] = Form.useForm()
  const watchedProductShape = Form.useWatch('shape', productForm)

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
  const categories = useQuery({
    queryKey: ['master', 'categories'],
    queryFn: () => apiGet<Option[]>('/api/master/categories'),
  })
  const types = useQuery({
    queryKey: ['master', 'types'],
    queryFn: () => apiGet<Option[]>('/api/master/types'),
  })
  const units = useQuery({
    queryKey: ['master', 'units'],
    queryFn: () => apiGet<Option[]>('/api/master/units'),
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

  const createProduct = useMutation({
    mutationFn: ({ id, values }: { id: string; values: Record<string, unknown> }) =>
      apiSend('POST', `/api/master-data-requests/${id}/create-product`, values),
    onSuccess: async () => {
      message.success('Produk dibuat dan pengajuan dipenuhi')
      setCreatingProduct(null)
      productForm.resetFields()
      await refresh()
      await queryClient.invalidateQueries({ queryKey: ['master', 'products'] })
    },
    onError: (error: Error) => message.error(error.message),
  })

  const approveMeasurement = useMutation({
    mutationFn: (id: string) =>
      apiSend('POST', `/api/master-data-requests/${id}/approve-measurement`, {}),
    onSuccess: async () => {
      message.success('Ukuran produk disetujui dan diterapkan ke Master Data')
      await refresh()
      await queryClient.invalidateQueries({ queryKey: ['master', 'products'] })
    },
    onError: (error: Error) => message.error(error.message),
  })

  function openCreateProduct(row: MasterDataRequestRow) {
    const payload = row.payload
    const unit = payload.unit
    const unitId =
      typeof unit === 'string'
        ? (units.data ?? []).find((option) => option.name === unit)?.id
        : undefined
    productForm.setFieldsValue({
      name: String(payload.name ?? ''),
      code: String(payload.code ?? ''),
      categoryId: typeof payload.categoryId === 'string' ? payload.categoryId : undefined,
      typeId: typeof payload.typeId === 'string' ? payload.typeId : undefined,
      unitId,
      shape: shapeFromPayload(payload),
      lengthCm: mmToCm(payload.lengthMm),
      widthCm: mmToCm(payload.widthMm),
      heightCm: mmToCm(payload.heightMm),
      diameterCm: mmToCm(payload.diameterMm),
      cbmPerUnit: undefined,
    })
    setCreatingProduct(row)
  }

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
    if (row.source === 'warehouse_measurement') {
      if (row.status === 'submitted') {
        items.push({ key: 'reject', label: 'Tolak pengajuan', onClick: () => setRejecting(row) })
      }
      return items
    }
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
      if (
        row.requestType === 'product' &&
        row.source === 'offline_capture' &&
        role === 'superadmin'
      ) {
        items.push({
          key: 'create-product',
          label: 'Buat produk dari pengajuan',
          onClick: () => openCreateProduct(row),
        })
      }
      items.push({ key: 'fulfill', label: 'Penuhi pengajuan', onClick: () => setFulfilling(row) })
    }
    return items
  }

  function primaryActionFor(row: MasterDataRequestRow) {
    if (!canReview) return null
    if (row.source === 'warehouse_measurement') {
      if (row.status !== 'submitted') return null
      return {
        label: 'Setujui ukuran',
        onClick: () =>
          confirm({
            title: `Setujui ukuran ${requestDisplayName(row)}?`,
            description:
              'Dimensi dan volume produk di Master Data akan diperbarui sesuai hasil pengukuran gudang.',
            okText: 'Setujui & terapkan',
            onConfirm: () => approveMeasurement.mutate(row.id),
          }),
      }
    }
    if (
      row.requestType === 'product' &&
      row.source === 'offline_capture' &&
      role === 'superadmin' &&
      ['submitted', 'approved'].includes(row.status)
    ) {
      return {
        label: 'Buat produk',
        onClick: () => openCreateProduct(row),
      }
    }
    if (row.status === 'submitted') {
      return {
        label: 'Tinjau',
        onClick: () =>
          confirm({
            title: `Setujui pengajuan ${String(row.payload?.name ?? '')}?`,
            description: 'Pengajuan yang disetujui bisa dipenuhi ke data master resmi.',
            okText: 'Setujui',
            onConfirm: () => action.mutate({ id: row.id, path: 'approve' }),
          }),
      }
    }
    return null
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
      render: (_, row) => {
        const summary = payloadMeasurementSummary(row.payload)
        return (
          <div className="product-cell__text">
            <span style={{ fontWeight: 500 }}>{requestDisplayName(row)}</span>
            {row.source === 'warehouse_measurement' && (
              <span className="product-cell__meta">Perubahan ukuran produk</span>
            )}
            {summary && <span className="product-cell__meta">{summary}</span>}
          </div>
        )
      },
    },
    {
      title: 'Pemohon',
      key: 'requester',
      width: 150,
      render: (_, row) => row.requester?.username ?? '-',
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
      width: 170,
      align: 'right',
      render: (_, row) => {
        const primary = primaryActionFor(row)
        return (
          <Space size={4}>
            {primary && (
              <Button type="primary" size="small" onClick={primary.onClick}>
                {primary.label}
              </Button>
            )}
            <RowActions items={actionsFor(row)} label="Aksi lainnya" />
          </Space>
        )
      },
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
                <span className="data-card__title">{requestDisplayName(row)}</span>
                <span className="data-card__subtitle">
                  {row.source === 'warehouse_measurement'
                    ? 'Perubahan ukuran produk'
                    : typeLabel(row.requestType)}
                </span>
              </div>
              <StatusTag status={row.status} />
            </div>
            <div className="data-card__body">
              <div className="data-card__row">
                <span className="label">Pemohon</span>
                <span className="value">{row.requester?.username ?? '-'}</span>
              </div>
              <div className="data-card__row">
                <span className="label">Dibuat</span>
                <span className="value">{formatDateTime(row.createdAt)}</span>
              </div>
              {payloadMeasurementSummary(row.payload) && (
                <div className="data-card__row">
                  <span className="label">Ukuran</span>
                  <span className="value">{payloadMeasurementSummary(row.payload)}</span>
                </div>
              )}
            </div>
            {actionsFor(row).length > 0 && (
              <div className="data-card__actions">
                <Space wrap>
                  {primaryActionFor(row) && (
                    <Button type="primary" onClick={() => primaryActionFor(row)?.onClick()}>
                      {primaryActionFor(row)?.label}
                    </Button>
                  )}
                  <RowActions items={actionsFor(row)} label="Aksi lainnya" />
                </Space>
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
            description="Pengajuan akan ditinjau sebelum masuk ke data master resmi."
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

      <Modal
        title={`Buat produk - ${String(creatingProduct?.payload?.name ?? 'pengajuan')}`}
        open={Boolean(creatingProduct)}
        onCancel={() => setCreatingProduct(null)}
        onOk={() => productForm.submit()}
        okText="Simpan produk"
        cancelText="Batal"
        confirmLoading={createProduct.isPending}
        destroyOnHidden
        width={860}
        className="app-modal"
      >
        <p className="muted" style={{ marginBottom: 16 }}>
          Lengkapi data produk dari lapangan. Kode dan kategori wajib diisi; tipe, satuan, dan
          dimensi boleh dilengkapi kemudian. Setelah disimpan, pengajuan dipenuhi dan pembelian
          lapangan dilanjutkan otomatis.
        </p>
        <div className="photo-measure-section">
          <h3>Analisa foto untuk mengisi dimensi</h3>
          <p className="muted">
            Gunakan foto lapangan yang sudah diunggah atau ambil foto baru dengan kartu acuan. Hasil
            ukur akan mengisi bentuk dan dimensi produk di bawah.
          </p>
          <PhotoMeasureAnalyzer
            key={creatingProduct?.id ?? 'product-photo'}
            photos={(creatingProduct?.photos ?? []).map((photo) => ({
              id: photo.id,
              side: photo.side,
              label: photoSideLabels[photo.side] ?? photo.side,
              url: `/api/purchasing/capture/photos/${photo.id}`,
            }))}
            shape={watchedProductShape ?? shapeFromPayload(creatingProduct?.payload ?? {})}
            initialValues={{
              lengthMm: payloadPositive(creatingProduct?.payload?.lengthMm),
              widthMm: payloadPositive(creatingProduct?.payload?.widthMm),
              heightMm: payloadPositive(creatingProduct?.payload?.heightMm),
              diameterMm: payloadPositive(creatingProduct?.payload?.diameterMm),
            }}
            onShapeChange={(shape) => productForm.setFieldValue('shape', shape)}
            onApply={(result) => {
              const dims = dimensionsCmFromMm(result)
              const cbm = cbmFromDimensionsMm(result)
              productForm.setFieldsValue({
                shape: result.shape,
                lengthCm: dims.lengthCm,
                widthCm: dims.widthCm,
                heightCm: dims.heightCm,
                diameterCm: dims.diameterCm,
                cbmPerUnit: cbm > 0 ? cbm : undefined,
              })
              message.success('Hasil ukur diterapkan ke dimensi produk.')
            }}
          />
        </div>
        <Form
          form={productForm}
          layout="vertical"
          onFinish={(values) => {
            if (!creatingProduct) return
            createProduct.mutate({ id: creatingProduct.id, values })
          }}
          onFinishFailed={(errorInfo) => focusFirstError(productForm, errorInfo)}
        >
          <div className="form-grid">
            <Form.Item
              name="code"
              label="Kode produk"
              rules={[{ required: true, whitespace: true, message: 'Isi kode produk.' }]}
            >
              <Input placeholder="Contoh: LMP-12V" />
            </Form.Item>
            <Form.Item
              name="name"
              label="Nama produk"
              rules={[{ required: true, whitespace: true, message: 'Isi nama produk.' }]}
            >
              <Input />
            </Form.Item>
            <Form.Item
              name="categoryId"
              label="Kategori"
              rules={[{ required: true, message: 'Pilih kategori.' }]}
            >
              <Select
                showSearch
                optionFilterProp="label"
                options={(categories.data ?? []).map((row) => ({
                  value: row.id,
                  label: `${row.name} (${row.code ?? '-'})`,
                }))}
              />
            </Form.Item>
            <Form.Item name="typeId" label="Tipe">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                options={(types.data ?? []).map((row) => ({
                  value: row.id,
                  label: row.name,
                }))}
              />
            </Form.Item>
            <Form.Item name="unitId" label="Satuan">
              <Select
                allowClear
                showSearch
                optionFilterProp="label"
                options={(units.data ?? []).map((row) => ({
                  value: row.id,
                  label: row.name,
                }))}
              />
            </Form.Item>
            <Form.Item name="cbmPerUnit" label="Volume per unit (CBM)">
              <InputNumber min={0} step={0.000001} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="shape"
              label="Bentuk barang"
              rules={[{ required: true, message: 'Pilih bentuk barang.' }]}
            >
              <Select
                options={shapeOptions}
                onChange={(shape) => {
                  if (shape === 'cylinder') {
                    productForm.setFieldsValue({ lengthCm: undefined, widthCm: undefined })
                  } else if (shape === 'sphere') {
                    productForm.setFieldsValue({
                      lengthCm: undefined,
                      widthCm: undefined,
                      heightCm: undefined,
                    })
                  } else {
                    productForm.setFieldsValue({ diameterCm: undefined })
                  }
                }}
              />
            </Form.Item>
            <Form.Item
              noStyle
              shouldUpdate={(previous, current) => previous.shape !== current.shape}
            >
              {({ getFieldValue }) => {
                const shape = String(getFieldValue('shape') ?? 'box')
                if (shape === 'cylinder') {
                  return (
                    <>
                      <Form.Item name="diameterCm" label="Diameter (cm)">
                        <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                      </Form.Item>
                      <Form.Item name="heightCm" label="Tinggi (cm)">
                        <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                      </Form.Item>
                    </>
                  )
                }
                if (shape === 'sphere') {
                  return (
                    <Form.Item name="diameterCm" label="Diameter (cm)">
                      <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                    </Form.Item>
                  )
                }
                return (
                  <>
                    <Form.Item name="lengthCm" label="Panjang (cm)">
                      <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="widthCm" label="Lebar (cm)">
                      <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="heightCm" label="Tinggi (cm)">
                      <InputNumber min={0} step={0.01} style={{ width: '100%' }} />
                    </Form.Item>
                  </>
                )
              }}
            </Form.Item>
          </div>
        </Form>
      </Modal>
    </>
  )
}

function mmToCm(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? Math.round((parsed / 10) * 100) / 100 : undefined
}
