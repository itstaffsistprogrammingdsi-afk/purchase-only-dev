import { useEffect, useMemo, useState } from 'react'
import { Alert, App, Button, Col, Form, Input, InputNumber, Modal, Row, Select, Space } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { Ban, CheckCircle2, FilePlus2, Plus, Save, Send, Trash2, XCircle } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import StatusTag from '~/components/status_tag'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, formatDateTime, formatQuantity } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'

type Person = { username: string; fullName?: string | null }

type PurchaseRequestItem = {
  id?: string
  productId?: string
  variantId?: string | null
  requestedQty: string
  approvedQty: string
  fulfilledQty?: string
  notes?: string | null
  product?: { name: string; code: string | null } | null
  variant?: { name: string; code?: string | null } | null
}

type PurchaseRequestRow = {
  id: string
  requestNumber: string
  status: string
  notes: string | null
  createdAt: string
  requesterWarehouseId: string
  sourceWarehouseId: string
  requesterDivisionId: string
  requester?: Person | null
  approver?: Person | null
  items?: PurchaseRequestItem[]
}

type Option = {
  id: string
  name: string
  code?: string | null
  type?: string | null
  variants?: { id: string; name: string; code?: string | null }[]
}

type FormItem = {
  id?: string
  productId: string
  variantId?: string
  requestedQty: number
  approvedQty: number
  notes?: string
}

type FormValues = {
  requesterWarehouseId: string
  sourceWarehouseId: string
  requesterDivisionId: string
  notes?: string
  items: FormItem[]
}

const manageRoles = ['superadmin', 'branch_warehouse_staff', 'main_warehouse_supervisor']
const approveRoles = ['superadmin', 'main_warehouse_supervisor']

const statusOptions = [
  { value: 'draft', label: 'Belum selesai' },
  { value: 'submitted', label: 'Diajukan' },
  { value: 'approved', label: 'Disetujui' },
  { value: 'rejected', label: 'Ditolak' },
  { value: 'cancelled', label: 'Dibatalkan' },
  { value: 'fulfilled', label: 'Terpenuhi' },
]

function personName(person?: Person | null) {
  return person?.fullName?.trim() || person?.username || '-'
}

function emptyItem(): FormItem {
  return { productId: '', requestedQty: 1, approvedQty: 1 }
}

function toFormValues(row: PurchaseRequestRow, mirrorApproved = false): FormValues {
  const items = (row.items ?? []).map((item) => ({
    id: item.id,
    productId: item.productId ?? '',
    variantId: item.variantId ?? undefined,
    requestedQty: Number(item.requestedQty),
    approvedQty: mirrorApproved ? Number(item.requestedQty) : Number(item.approvedQty),
    notes: item.notes ?? undefined,
  }))

  return {
    requesterWarehouseId: row.requesterWarehouseId,
    sourceWarehouseId: row.sourceWarehouseId,
    requesterDivisionId: row.requesterDivisionId,
    notes: row.notes ?? undefined,
    items: items.length > 0 ? items : [emptyItem()],
  }
}

export default function PurchaseRequestsPage() {
  const page = usePage()
  const role = page.props.user?.role ?? ''
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<PurchaseRequestRow | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [rejecting, setRejecting] = useState<PurchaseRequestRow | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string | undefined>()
  const debouncedSearch = useDebouncedValue(search)
  const [saving, setSaving] = useState(false)
  const [form] = Form.useForm<FormValues>()
  const [rejectForm] = Form.useForm()

  const canManage = manageRoles.includes(role)
  const canApprove = approveRoles.includes(role)
  const isDraft = !selected || selected.status === 'draft'
  const canEdit = isDraft && canManage
  const approvedEditable = selected?.status === 'submitted' && canApprove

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
  const masterError = warehouses.error ?? divisions.error ?? products.error

  const defaultSourceWarehouseId = useMemo(() => {
    const rows = warehouses.data ?? []
    return rows.find((row) => row.type === 'main')?.id ?? rows[0]?.id
  }, [warehouses.data])

  useEffect(() => {
    if (selected || !defaultSourceWarehouseId) return
    if (!form.getFieldValue('sourceWarehouseId')) {
      form.setFieldValue('sourceWarehouseId', defaultSourceWarehouseId)
    }
  }, [defaultSourceWarehouseId, form, selected])

  useEffect(() => {
    if (rejecting) rejectForm.resetFields()
  }, [rejectForm, rejecting])

  function handleValuesChange(changedValues: { items?: Partial<FormItem>[] }) {
    if (!isDraft || !canEdit || !Array.isArray(changedValues.items)) return

    changedValues.items.forEach((item, index) => {
      if (typeof item?.requestedQty === 'number') {
        form.setFieldValue(['items', index, 'approvedQty'], item.requestedQty)
      }
    })
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['purchase-requests'] })

  async function loadRequest(id: string) {
    const row = await apiGet<PurchaseRequestRow>(`/api/purchase-requests/${id}`)
    setFormOpen(true)
    setSelected(row)
    form.setFieldsValue(toFormValues(row, row.status === 'draft'))
  }

  function startNew() {
    setSelected(null)
    setFormOpen(true)
    setRejecting(null)
    form.resetFields()
    form.setFieldsValue({
      sourceWarehouseId: defaultSourceWarehouseId,
      items: [emptyItem()],
    })
  }

  function closeEditor() {
    setFormOpen(false)
    setSelected(null)
    setRejecting(null)
    form.resetFields()
  }

  async function saveDraft(submit: boolean) {
    if (!canEdit) return

    const values = await form.validateFields().catch(() => null)
    if (!values) return
    if (!values.sourceWarehouseId) {
      message.error('Gudang sumber belum tersedia.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        requesterWarehouseId: values.requesterWarehouseId,
        sourceWarehouseId: values.sourceWarehouseId,
        requesterDivisionId: values.requesterDivisionId,
        notes: values.notes,
        items: values.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId || undefined,
          requestedQty: item.requestedQty,
          notes: item.notes || undefined,
        })),
      }

      const saved =
        selected?.status === 'draft' && selected.id
          ? await apiSend<PurchaseRequestRow>(
              'PUT',
              `/api/purchase-requests/${selected.id}`,
              payload
            )
          : await apiSend<PurchaseRequestRow>('POST', '/api/purchase-requests', payload)

      if (submit) {
        await apiSend('POST', `/api/purchase-requests/${saved.id}/submit`, {})
      }

      await refresh()
      await loadRequest(saved.id)
      message.success(submit ? 'Permintaan diajukan' : 'Permintaan disimpan sementara')
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Gagal menyimpan permintaan pembelian')
      await refresh()
    } finally {
      setSaving(false)
    }
  }

  async function approveRequest() {
    if (!selected || selected.status !== 'submitted') return

    const values = await form.validateFields().catch(() => null)
    if (!values) return
    if (values.items.some((item) => !item.id)) {
      message.error('Barang permintaan belum lengkap.')
      return
    }
    if (values.items.every((item) => Number(item.approvedQty) <= 0)) {
      message.error('Minimal satu item harus disetujui lebih dari 0.')
      return
    }

    setSaving(true)
    try {
      await apiSend('POST', `/api/purchase-requests/${selected.id}/approve`, {
        items: values.items.map((item) => ({
          id: item.id,
          approvedQty: Number(item.approvedQty),
        })),
      })
      await refresh()
      await loadRequest(selected.id)
      message.success('Permintaan disetujui')
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Gagal menyetujui permintaan')
    } finally {
      setSaving(false)
    }
  }

  function openReject() {
    if (!selected) return
    setRejecting(selected)
  }

  async function rejectRequest(values: { notes: string }) {
    if (!rejecting) return

    setSaving(true)
    try {
      await apiSend('POST', `/api/purchase-requests/${rejecting.id}/reject`, values)
      await refresh()
      await loadRequest(rejecting.id)
      setRejecting(null)
      message.success('Permintaan ditolak')
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'Gagal menolak permintaan')
    } finally {
      setSaving(false)
    }
  }

  function cancelRequest() {
    if (!selected) return

    confirm({
      title: `Batalkan ${selected.requestNumber}?`,
      description:
        'Status permintaan berubah menjadi dibatalkan. Permintaan tidak bisa dilanjutkan sebelum dibuat ulang.',
      okText: 'Batalkan permintaan',
      danger: true,
      onConfirm: async () => {
        setSaving(true)
        try {
          await apiSend('POST', `/api/purchase-requests/${selected.id}/cancel`, {})
          await refresh()
          await loadRequest(selected.id)
          message.success('Permintaan dibatalkan')
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Gagal membatalkan permintaan')
        } finally {
          setSaving(false)
        }
      },
    })
  }

  function deleteRequest() {
    if (!selected) return

    confirm({
      title: `Hapus ${selected.requestNumber}?`,
      description:
        'Permintaan beserta barang dan riwayat statusnya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.',
      okText: 'Hapus permanen',
      danger: true,
      onConfirm: async () => {
        setSaving(true)
        try {
          await apiSend('DELETE', `/api/purchase-requests/${selected.id}`)
          startNew()
          await refresh()
          message.success('Permintaan pembelian dihapus')
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Gagal menghapus permintaan')
        } finally {
          setSaving(false)
        }
      },
    })
  }

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase()
    return (requests.data ?? []).filter((row) => {
      if (statusFilter && row.status !== statusFilter) return false
      if (!needle) return true
      return [row.requestNumber, personName(row.requester), personName(row.approver), row.notes]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    })
  }, [debouncedSearch, requests.data, statusFilter])

  const columns: ColumnsType<PurchaseRequestRow> = [
    {
      title: 'Nomor Permintaan',
      dataIndex: 'requestNumber',
      render: (value: string, row) => (
        <Button
          type="link"
          style={{ padding: 0, height: 'auto' }}
          onClick={() => void loadRequest(row.id)}
        >
          {value}
        </Button>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 88,
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: 'Jumlah barang',
      align: 'right',
      width: 64,
      render: (_, row) => row.items?.length ?? 0,
    },
    {
      title: 'Pemohon',
      render: (_, row) => personName(row.requester),
    },
    {
      title: 'Penyetuju',
      render: (_, row) => (row.approver ? personName(row.approver) : '-'),
    },
    {
      title: 'Tanggal',
      dataIndex: 'createdAt',
      width: 105,
      render: (value: string) => <span className="tabular">{formatDateTime(value)}</span>,
    },
  ]

  const showEditor = Boolean(selected) || (canManage && formOpen)
  const statusMessage = selected
    ? selected.status === 'approved'
      ? 'Permintaan sudah disetujui dan tidak bisa diubah. Jumlah disetujui di bawah adalah hasil persetujuan.'
      : selected.status === 'submitted' && canApprove
        ? 'Sesuaikan jumlah disetujui per barang, lalu tekan Setujui.'
        : selected.status === 'submitted'
          ? 'Permintaan menunggu persetujuan. Hanya supervisor yang dapat mengubah jumlah disetujui.'
          : ['rejected', 'cancelled', 'fulfilled'].includes(selected.status)
            ? 'Permintaan ini hanya bisa dilihat.'
            : null
    : null

  return (
    <Page
      title="Permintaan Pembelian"
      description="Buat, tinjau, dan setujui permintaan pembelian dari gudang cabang."
      wide
      actions={
        canManage ? (
          <Button type="primary" icon={<FilePlus2 size={16} />} onClick={startNew}>
            Buat permintaan
          </Button>
        ) : undefined
      }
    >
      <Row gutter={[16, 16]}>
        {showEditor && (
          <Col xs={24} xl={12}>
            <section className="panel-card">
              <div className="section-heading">
                <h2>
                  {selected ? `Permintaan ${selected.requestNumber}` : 'Permintaan Pembelian Baru'}
                </h2>
                <div className="section-heading__actions">
                  {selected ? (
                    <StatusTag status={selected.status} />
                  ) : (
                    <span className="muted" style={{ fontSize: 12 }}>
                      Formulir baru
                    </span>
                  )}
                  <Button size="small" onClick={closeEditor}>
                    Tutup
                  </Button>
                </div>
              </div>

              {statusMessage && (
                <Alert
                  type={selected?.status === 'approved' ? 'success' : 'info'}
                  showIcon
                  title={statusMessage}
                  style={{ marginBottom: 16 }}
                />
              )}

              {!warehouses.isLoading &&
                !warehouses.error &&
                !defaultSourceWarehouseId &&
                !selected?.sourceWarehouseId && (
                  <Alert
                    type="warning"
                    showIcon
                    title="Gudang sumber belum tersedia. Tambahkan gudang utama terlebih dahulu."
                    style={{ marginBottom: 16 }}
                  />
                )}

              {masterError && (
                <Alert
                  type="error"
                  showIcon
                  message="Data master gagal dimuat"
                  description={masterError.message}
                  action={
                    <Button
                      size="small"
                      onClick={() => {
                        void warehouses.refetch()
                        void divisions.refetch()
                        void products.refetch()
                      }}
                    >
                      Coba lagi
                    </Button>
                  }
                  style={{ marginBottom: 16 }}
                />
              )}

              <Form
                form={form}
                layout="vertical"
                initialValues={{ items: [emptyItem()] }}
                onValuesChange={handleValuesChange}
              >
                <Form.Item name="sourceWarehouseId" hidden rules={[{ required: true }]}>
                  <Input />
                </Form.Item>

                <Row gutter={16}>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="requesterWarehouseId"
                      label="Gudang pemohon"
                      rules={[{ required: true, message: 'Pilih gudang pemohon.' }]}
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="Cari gudang"
                        disabled={!canEdit}
                        options={(warehouses.data ?? []).map((row) => ({
                          value: row.id,
                          label: `${row.name} (${row.code ?? '-'})`,
                        }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={12}>
                    <Form.Item
                      name="requesterDivisionId"
                      label="Divisi pemohon"
                      rules={[{ required: true, message: 'Pilih divisi pemohon.' }]}
                    >
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="Cari divisi"
                        disabled={!canEdit}
                        options={(divisions.data ?? []).map((row) => ({
                          value: row.id,
                          label: `${row.name} (${row.code ?? '-'})`,
                        }))}
                      />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="notes" label="Catatan">
                      <Input.TextArea
                        rows={2}
                        maxLength={2000}
                        disabled={!canEdit}
                        placeholder="Kebutuhan, tenggat, atau konteks tambahan"
                      />
                    </Form.Item>
                  </Col>
                </Row>

                <Form.List name="items">
                  {(fields, { add, remove }) => (
                    <>
                      <Space orientation="vertical" size={12} style={{ width: '100%' }}>
                        {fields.map((field, index) => (
                          <div className="purchase-request-item" key={field.key}>
                            <div className="purchase-request-item__head">
                              <strong>Barang {index + 1}</strong>
                              <Button
                                type="text"
                                danger
                                aria-label={`Hapus barang ${index + 1}`}
                                icon={<Trash2 size={16} />}
                                disabled={!canEdit || fields.length === 1}
                                onClick={() => remove(field.name)}
                              />
                            </div>

                            <Form.Item name={[field.name, 'id']} hidden>
                              <Input />
                            </Form.Item>

                            <Form.Item
                              name={[field.name, 'productId']}
                              label="Produk"
                              rules={[{ required: true, message: 'Pilih produk.' }]}
                            >
                              <Select
                                showSearch
                                optionFilterProp="label"
                                placeholder="Cari produk"
                                disabled={!canEdit}
                                onChange={() =>
                                  form.setFieldValue(['items', field.name, 'variantId'], undefined)
                                }
                                options={(products.data ?? []).map((row) => ({
                                  value: row.id,
                                  label: `${row.name} (${row.code ?? '-'})`,
                                }))}
                              />
                            </Form.Item>

                            <Form.Item noStyle dependencies={[['items', field.name, 'productId']]}>
                              {({ getFieldValue }) => {
                                const productId = getFieldValue(['items', field.name, 'productId'])
                                const product = (products.data ?? []).find(
                                  (row) => row.id === productId
                                )
                                const variants = product?.variants ?? []
                                return (
                                  <Form.Item
                                    name={[field.name, 'variantId']}
                                    label="Varian (opsional)"
                                    extra={
                                      product
                                        ? variants.length > 0
                                          ? 'Pilih varian warna/atribut untuk SKU ini.'
                                          : 'SKU ini belum memiliki varian.'
                                        : undefined
                                    }
                                  >
                                    <Select
                                      allowClear
                                      showSearch
                                      optionFilterProp="label"
                                      placeholder={
                                        variants.length > 0 ? 'Pilih varian' : 'Belum ada varian'
                                      }
                                      disabled={!canEdit || variants.length === 0}
                                      options={variants.map((variant) => ({
                                        value: variant.id,
                                        label: `${variant.name}${variant.code ? ` (${variant.code})` : ''}`,
                                      }))}
                                    />
                                  </Form.Item>
                                )
                              }}
                            </Form.Item>

                            <Row gutter={12}>
                              <Col xs={24} md={8}>
                                <Form.Item
                                  name={[field.name, 'requestedQty']}
                                  label="Jumlah diminta"
                                  rules={[
                                    { required: true, message: 'Isi jumlah diminta.' },
                                    { type: 'number', min: 1, message: 'Minimal 1.' },
                                  ]}
                                >
                                  <InputNumber
                                    min={1}
                                    precision={0}
                                    disabled={!canEdit}
                                    style={{ width: '100%' }}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={8}>
                                <Form.Item
                                  name={[field.name, 'approvedQty']}
                                  label="Jumlah disetujui"
                                  dependencies={[['items', field.name, 'requestedQty']]}
                                  rules={[
                                    { required: true, message: 'Isi jumlah disetujui.' },
                                    ({ getFieldValue }) => ({
                                      validator(_, value) {
                                        const requested = Number(
                                          getFieldValue(['items', field.name, 'requestedQty']) ?? 0
                                        )
                                        if (value === undefined || value === null) {
                                          return Promise.resolve()
                                        }
                                        if (Number(value) < 0) {
                                          return Promise.reject(new Error('Minimal 0.'))
                                        }
                                        if (Number(value) > requested) {
                                          return Promise.reject(
                                            new Error(`Maksimal ${formatQuantity(requested)}.`)
                                          )
                                        }
                                        return Promise.resolve()
                                      },
                                    }),
                                  ]}
                                >
                                  <InputNumber
                                    min={0}
                                    precision={0}
                                    disabled={!approvedEditable}
                                    style={{ width: '100%' }}
                                  />
                                </Form.Item>
                              </Col>
                              <Col xs={24} md={8}>
                                <Form.Item name={[field.name, 'notes']} label="Catatan barang">
                                  <Input disabled={!canEdit} placeholder="Opsional" />
                                </Form.Item>
                              </Col>
                            </Row>
                          </div>
                        ))}
                      </Space>

                      {canEdit && (
                        <Button
                          icon={<Plus size={16} />}
                          style={{ marginTop: 12 }}
                          onClick={() => add(emptyItem())}
                        >
                          Tambah barang
                        </Button>
                      )}
                    </>
                  )}
                </Form.List>

                <Space wrap style={{ marginTop: 20 }}>
                  {canEdit && (
                    <Button
                      icon={<Save size={16} />}
                      loading={saving}
                      onClick={() => void saveDraft(false)}
                    >
                      Simpan sementara
                    </Button>
                  )}
                  {canEdit && (
                    <Button
                      type="primary"
                      icon={<Send size={16} />}
                      loading={saving}
                      onClick={() => void saveDraft(true)}
                    >
                      Ajukan permintaan
                    </Button>
                  )}
                  {selected?.status === 'submitted' && canApprove && (
                    <Button
                      type="primary"
                      icon={<CheckCircle2 size={16} />}
                      loading={saving}
                      onClick={() => void approveRequest()}
                    >
                      Setujui
                    </Button>
                  )}
                  {selected?.status === 'submitted' && canApprove && (
                    <Button
                      danger
                      icon={<XCircle size={16} />}
                      disabled={saving}
                      onClick={openReject}
                    >
                      Tolak
                    </Button>
                  )}
                  {selected &&
                    ['draft', 'submitted', 'approved'].includes(selected.status) &&
                    canManage && (
                      <Button icon={<Ban size={16} />} disabled={saving} onClick={cancelRequest}>
                        Batalkan
                      </Button>
                    )}
                  {selected &&
                    ['draft', 'rejected', 'cancelled'].includes(selected.status) &&
                    canManage && (
                      <Button
                        danger
                        icon={<Trash2 size={16} />}
                        disabled={saving}
                        onClick={deleteRequest}
                      >
                        Hapus
                      </Button>
                    )}
                </Space>
              </Form>
            </section>
          </Col>
        )}

        <Col xs={24} xl={showEditor ? 12 : 24}>
          <section className="panel-card">
            <div className="section-heading">
              <h2>Daftar Permintaan</h2>
              <span className="muted" style={{ fontSize: 12 }}>
                {filtered.length} permintaan
              </span>
            </div>

            <Space wrap style={{ marginBottom: 12 }}>
              <Input
                allowClear
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nomor atau pemohon"
                aria-label="Cari permintaan pembelian"
                style={{ width: 200 }}
              />
              <Select
                allowClear
                value={statusFilter}
                onChange={setStatusFilter}
                placeholder="Semua status"
                options={statusOptions}
                aria-label="Filter status permintaan"
                style={{ width: 150 }}
              />
            </Space>

            <div className="purchase-request-list">
              <DataTable
                rows={filtered}
                columns={columns}
                rowKey="id"
                loading={requests.isLoading}
                error={requests.error as Error | null}
                onRetry={() => requests.refetch()}
                isFiltered={Boolean(search.trim() || statusFilter)}
                emptyTitle="Belum ada permintaan pembelian"
                emptyDescription={
                  canManage
                    ? 'Mulai dengan membuat permintaan pertama untuk kebutuhan gudang atau divisi.'
                    : 'Permintaan yang masuk akan tampil di sini setelah dibuat oleh pemohon.'
                }
                emptyAction={
                  canManage ? (
                    <Button type="primary" icon={<Plus size={16} />} onClick={startNew}>
                      Buat permintaan pertama
                    </Button>
                  ) : undefined
                }
                pageSize={6}
                mobileCard={(row) => (
                  <>
                    <div className="data-card__head">
                      <div className="data-card__identity">
                        <span className="data-card__eyebrow">Permintaan pembelian</span>
                        <span className="data-card__title">{row.requestNumber}</span>
                      </div>
                      <StatusTag status={row.status} />
                    </div>
                    <div className="data-card__body">
                      <div className="data-card__row">
                        <span className="label">Barang</span>
                        <span className="value">{row.items?.length ?? 0} item</span>
                      </div>
                      <div className="data-card__row">
                        <span className="label">Pemohon</span>
                        <span className="value">{personName(row.requester)}</span>
                      </div>
                      <div className="data-card__row">
                        <span className="label">Penyetuju</span>
                        <span className="value">
                          {row.approver ? personName(row.approver) : '-'}
                        </span>
                      </div>
                      <div className="data-card__row">
                        <span className="label">Tanggal</span>
                        <span className="value">{formatDateTime(row.createdAt)}</span>
                      </div>
                    </div>
                    <div className="data-card__actions">
                      <Button onClick={() => void loadRequest(row.id)}>Buka</Button>
                    </div>
                  </>
                )}
              />
            </div>
          </section>
        </Col>
      </Row>

      <Modal
        title={rejecting ? `Tolak ${rejecting.requestNumber}` : 'Tolak permintaan'}
        open={Boolean(rejecting)}
        onCancel={() => setRejecting(null)}
        onOk={() => rejectForm.submit()}
        okText="Tolak permintaan"
        cancelText="Batal"
        okButtonProps={{ danger: true }}
        confirmLoading={saving}
        destroyOnHidden
        className="app-modal"
      >
        <p className="muted" style={{ marginBottom: 16 }}>
          Sertakan alasan yang bisa dibaca pemohon. Status permintaan akan berubah menjadi ditolak.
        </p>
        <Form form={rejectForm} layout="vertical" onFinish={rejectRequest}>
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
