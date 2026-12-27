import { useMemo, useState } from 'react'
import { App, Button, Drawer, Form, Input, InputNumber, Select, Table, Typography } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Key } from 'react'
import { Save } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import FormSection from '~/components/form_section'
import { apiGet, apiSend, formatQuantity } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'
import { focusFirstError } from '~/lib/forms'
import { useMediaQuery } from '~/lib/hooks'

type PurchaseOption = {
  id: string
  internalNumber: string
  supplierInvoiceNumber: string | null
  createdAt: string
  supplier?: { id: string; name: string } | null
  batch?: { batchNumber: string } | null
}

type DetailRow = {
  id: string
  code: string | null
  purchaseDetailNumber: number | null
  qty: number
  totalCbm: string | null
  product?: { name: string; code: string | null; unit?: { name: string } | null } | null
  supplier?: { id: string; name: string } | null
}

type FormValues = {
  cityCode: 'GZ' | 'YW'
  shipmentMethod: 'SEA' | 'AIR'
  cartonQty?: number
}

type Props = {
  open: boolean
  onClose: () => void
  onCreated: () => void
}

const purchaseDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

function formatPurchaseDate(value?: string) {
  if (!value) return 'tanggal'
  const parts = purchaseDateFormatter.formatToParts(new Date(value))
  const values = new Map(parts.map((part) => [part.type, part.value]))
  return `${values.get('day')}${values.get('month')}${values.get('year')}`
}

export default function MarkingCodeCreateDrawer({ open, onClose, onCreated }: Props) {
  const { message } = App.useApp()
  const mobile = useMediaQuery('(max-width: 1023px)')
  const queryClient = useQueryClient()
  const [form] = Form.useForm<FormValues>()
  const [selectedPurchase, setSelectedPurchase] = useState<PurchaseOption>()
  const [purchaseSearch, setPurchaseSearch] = useState('')
  const [detailSearch, setDetailSearch] = useState('')
  const [selectedRows, setSelectedRows] = useState<DetailRow[]>([])
  const debouncedPurchaseSearch = useDebouncedValue(purchaseSearch)

  const purchases = useQuery({
    queryKey: ['marking-code-purchase-options', debouncedPurchaseSearch],
    queryFn: () =>
      apiGet<PurchaseOption[]>(
        `/api/marking-codes/purchase-options?search=${encodeURIComponent(
          debouncedPurchaseSearch
        )}&limit=30`
      ),
    enabled: open,
  })

  const details = useQuery({
    queryKey: ['marking-code-purchase-details', selectedPurchase?.id],
    queryFn: () =>
      apiGet<DetailRow[]>(`/api/marking-codes/purchase-options/${selectedPurchase?.id}/details`),
    enabled: open && Boolean(selectedPurchase?.id),
  })

  const purchaseOptions = useMemo(() => {
    const rows = purchases.data ?? []
    if (!selectedPurchase || rows.some((row) => row.id === selectedPurchase.id)) {
      return rows
    }
    return [selectedPurchase, ...rows]
  }, [purchases.data, selectedPurchase])

  const detailById = useMemo(
    () => new Map([...(details.data ?? []), ...selectedRows].map((row) => [row.id, row])),
    [details.data, selectedRows]
  )

  const filteredDetails = useMemo(() => {
    const needle = detailSearch.trim().toLowerCase()
    const rows = details.data ?? []
    if (!needle) return rows
    return rows.filter((row) =>
      [row.code, row.product?.name, row.product?.code, row.purchaseDetailNumber]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(needle))
    )
  }, [detailSearch, details.data])

  const selectedRowKeys = selectedRows.map((row) => row.id)
  const lockedSupplierId = selectedRows[0]?.supplier?.id
  const computedTotalCbm = selectedRows.reduce((total, row) => total + Number(row.totalCbm ?? 0), 0)
  const cityCode = Form.useWatch('cityCode', form)
  const shipmentMethod = Form.useWatch('shipmentMethod', form)
  const cartonQty = Form.useWatch('cartonQty', form) ?? 1

  const previewCode = [
    cityCode || 'kota',
    selectedPurchase?.batch?.batchNumber?.replaceAll('/', '-') || 'batch',
    'LUMINA',
    formatPurchaseDate(selectedPurchase?.createdAt),
    shipmentMethod || 'metode',
    'auto',
  ].join('/')

  const create = useMutation({
    mutationFn: (values: FormValues) =>
      apiSend('POST', '/api/marking-codes', {
        ...values,
        cartonQty: values.cartonQty ?? 1,
        purchaseDetailIds: selectedRows.map((row) => row.id),
      }),
    onSuccess: async () => {
      message.success('Kode label dibuat')
      resetDrawer()
      onCreated()
      onClose()
      await queryClient.invalidateQueries({ queryKey: ['marking-codes'] })
      await queryClient.invalidateQueries({ queryKey: ['purchase-detail'] })
    },
    onError: (error: Error) => message.error(error.message),
  })

  function resetDrawer() {
    form.resetFields()
    setSelectedPurchase(undefined)
    setSelectedRows([])
    setPurchaseSearch('')
    setDetailSearch('')
  }

  function handleClose() {
    if (create.isPending) return
    resetDrawer()
    onClose()
  }

  function handlePurchaseChange(value?: string) {
    const purchase = purchaseOptions.find((row) => row.id === value)
    setSelectedPurchase(purchase)
    setSelectedRows([])
    setDetailSearch('')
    form.setFieldValue('cartonQty', 1)
  }

  function handleSelectionChange(keys: Key[]) {
    setSelectedRows(
      keys
        .map((key) => detailById.get(String(key)))
        .filter((row): row is DetailRow => row !== undefined)
    )
  }

  async function handleSubmit(values: FormValues) {
    if (!selectedPurchase) {
      message.warning('Pilih pembelian dulu.')
      return
    }
    if (!selectedPurchase.batch?.batchNumber) {
      message.warning('Pembelian harus punya batch pengiriman sebelum dibuatkan kode label.')
      return
    }
    if (selectedRows.length < 1) {
      message.warning('Pilih minimal satu rincian pembelian.')
      return
    }
    create.mutate(values)
  }

  const columns: ColumnsType<DetailRow> = [
    {
      title: 'Nomor',
      key: 'number',
      width: 150,
      render: (_, row) =>
        row.code || `${selectedPurchase?.internalNumber ?? '-'}/${row.purchaseDetailNumber ?? '-'}`,
    },
    {
      title: 'Produk',
      key: 'product',
      render: (_, row) => (
        <span>
          {row.product?.name ?? '-'}
          {row.product?.code ? <span className="muted"> · {row.product.code}</span> : null}
        </span>
      ),
    },
    {
      title: 'Supplier',
      key: 'supplier',
      width: 150,
      render: (_, row) => row.supplier?.name ?? '-',
    },
    {
      title: 'Jumlah',
      dataIndex: 'qty',
      key: 'qty',
      align: 'right',
      width: 70,
      render: (value: number) => <span className="tabular">{formatQuantity(value)}</span>,
    },
    {
      title: 'Satuan',
      key: 'unit',
      width: 70,
      render: (_, row) => row.product?.unit?.name ?? '-',
    },
    {
      title: 'Volume (CBM)',
      dataIndex: 'totalCbm',
      key: 'totalCbm',
      align: 'right',
      width: 90,
      render: (value: string | null) => <span className="tabular">{formatQuantity(value)}</span>,
    },
  ]

  return (
    <Drawer
      title="Buat kode label karton"
      open={open}
      onClose={handleClose}
      size={mobile ? '100%' : 920}
      destroyOnHidden
      className="app-drawer"
      footer={
        <div className="drawer-sticky-footer">
          <Button onClick={handleClose} disabled={create.isPending}>
            Batal
          </Button>
          <Button
            type="primary"
            icon={<Save size={16} />}
            loading={create.isPending}
            disabled={!selectedPurchase || selectedRows.length === 0}
            onClick={() => form.submit()}
          >
            Simpan
          </Button>
        </div>
      }
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ shipmentMethod: 'SEA', cartonQty: 1 }}
        onFinish={handleSubmit}
        onFinishFailed={(errorInfo) => focusFirstError(form, errorInfo)}
      >
        <FormSection
          title="Pilih pembelian"
          description="Pilih satu pembelian yang sudah selesai dan memiliki rincian."
          columns={1}
        >
          <Form.Item label="Pembelian" required>
            <Select
              showSearch
              filterOption={false}
              value={selectedPurchase?.id}
              placeholder="Cari nomor pembelian, invoice, atau supplier"
              onSearch={setPurchaseSearch}
              onChange={handlePurchaseChange}
              loading={purchases.isFetching}
              options={purchaseOptions.map((purchase) => ({
                value: purchase.id,
                label: `${purchase.internalNumber} - ${purchase.supplier?.name ?? 'Supplier'}`,
              }))}
              notFoundContent="Pembelian tidak ditemukan"
              style={{ width: '100%' }}
            />
          </Form.Item>
        </FormSection>

        <FormSection
          title="Pilih rincian"
          description="Centang barang yang akan dicetak. Semua rincian harus dari supplier yang sama."
          columns={1}
        >
          <Input.Search
            allowClear
            value={detailSearch}
            placeholder="Cari produk atau nomor rincian"
            disabled={!selectedPurchase}
            onChange={(event) => setDetailSearch(event.target.value)}
            style={{ marginBottom: 12 }}
          />
          <Table
            size="small"
            rowKey="id"
            loading={details.isFetching}
            columns={columns}
            dataSource={filteredDetails}
            scroll={{ x: 'max-content' }}
            pagination={{ pageSize: 8 }}
            locale={{
              emptyText: selectedPurchase
                ? 'Rincian pembelian tidak ditemukan'
                : 'Pilih pembelian dulu',
            }}
            rowSelection={{
              selectedRowKeys,
              preserveSelectedRowKeys: true,
              onChange: handleSelectionChange,
              getCheckboxProps: (row) => ({
                disabled: Boolean(lockedSupplierId && row.supplier?.id !== lockedSupplierId),
              }),
            }}
          />
        </FormSection>

        <FormSection title="Generator" columns={2}>
          <div className="drawer-summary form-span-2">
            <div className="drawer-summary__item">
              <span className="drawer-summary__label">Rincian terpilih</span>
              <span className="drawer-summary__value">{selectedRows.length}</span>
            </div>
            <div className="drawer-summary__item">
              <span className="drawer-summary__label">Total volume (CBM)</span>
              <span className="drawer-summary__value drawer-summary__value--amount">
                {formatQuantity(computedTotalCbm)}
              </span>
            </div>
            <div className="drawer-summary__item">
              <span className="drawer-summary__label">Jumlah karton</span>
              <span className="drawer-summary__value">{formatQuantity(cartonQty)}</span>
            </div>
            <div className="drawer-summary__item">
              <span className="drawer-summary__label">Batch</span>
              <span className="drawer-summary__value">
                {selectedPurchase?.batch?.batchNumber ?? '-'}
              </span>
            </div>
          </div>

          <div className="form-span-2">
            <span className="muted" style={{ fontSize: 12 }}>
              Pratinjau kode
            </span>
            <Typography.Text
              copyable
              strong
              className="mono"
              style={{ display: 'block', marginTop: 4, wordBreak: 'break-all' }}
            >
              {previewCode}
            </Typography.Text>
            <p className="form-help" style={{ marginTop: 6 }}>
              Urutan kode: kota / batch / kode supplier / tanggal / metode / nomor urut. Nomor urut
              diisi otomatis saat disimpan.
            </p>
          </div>

          <Form.Item
            name="cityCode"
            label="Kota tujuan"
            rules={[{ required: true, message: 'Pilih kode kota.' }]}
          >
            <Select
              placeholder="Pilih kota tujuan"
              options={[
                { value: 'GZ', label: 'Guangzhou (GZ)' },
                { value: 'YW', label: 'Yiwu (YW)' },
              ]}
            />
          </Form.Item>

          <Form.Item
            name="shipmentMethod"
            label="Metode kirim"
            rules={[{ required: true, message: 'Pilih metode kirim.' }]}
          >
            <Select
              options={[
                { value: 'SEA', label: 'Laut (SEA)' },
                { value: 'AIR', label: 'Udara (AIR)' },
              ]}
            />
          </Form.Item>

          <Form.Item name="cartonQty" label="Kemasan karton">
            <InputNumber min={0} precision={0} style={{ width: '100%' }} />
          </Form.Item>
        </FormSection>
      </Form>
    </Drawer>
  )
}
