import {
  Children,
  cloneElement,
  isValidElement,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { App, Button, Form, Input, Modal, Image, Select } from 'antd'
import { ImageIcon, Plus, X } from 'lucide-react'
import type { ColumnsType } from 'antd/es/table'
import { usePage } from '@inertiajs/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'
import DataTable from '~/components/data_table'
import FilterBar from '~/components/filter_bar'
import MasterDataRequestPanel from '~/components/master_data_request_panel'
import DivisionPanel from '~/components/division_panel'
import ProductTypePanel from '~/components/product_type_panel'
import UnitPanel from '~/components/unit_panel'
import WarehousePanel from '~/components/warehouse_panel'
import {
  CalculationItemsPanel,
  CalculationOperandsPanel,
  CalculationTemplatesPanel,
  LocationsPanel,
  PersonsPanel,
  SupplierContactsPanel,
} from '~/components/master_data_catalogs'
import { apiGet, apiSend } from '~/lib/api'
import { useDebouncedValue } from '~/lib/hooks'

type Row = Record<string, unknown> & { id: string }
type PreviewPhoto = { src: string; label: string; trigger?: HTMLButtonElement | null }

function useMaster(path: string) {
  return useQuery({
    queryKey: ['master-data', path],
    queryFn: () => apiGet<Row[]>(`/api/master/${path}`),
  })
}

const PREVIEW_ACTION_LABELS: Record<string, string> = {
  flipY: 'Balik vertikal',
  flipX: 'Balik horizontal',
  rotateLeft: 'Putar ke kiri',
  rotateRight: 'Putar ke kanan',
  zoomOut: 'Perkecil foto',
  zoomIn: 'Perbesar foto',
}

function localizePreviewActions(node: ReactElement<{ children?: ReactNode }>) {
  const children = Children.map(node.props.children, (child) => {
    if (!isValidElement<{ 'aria-label'?: string; 'title'?: string }>(child)) return child
    const label = PREVIEW_ACTION_LABELS[child.props['aria-label'] ?? '']
    return label ? cloneElement(child, { 'aria-label': label, 'title': label }) : child
  })
  return cloneElement(node, undefined, children)
}

function ProductImage({
  path,
  label,
  onPreview,
}: {
  path: unknown
  label: string
  onPreview: (photo: PreviewPhoto) => void
}) {
  const [failed, setFailed] = useState(false)

  if (typeof path !== 'string' || !path || failed) {
    return (
      <span className="product-thumb" role="img" aria-label={`${label} belum ada`}>
        <ImageIcon size={15} strokeWidth={1.6} />
      </span>
    )
  }

  const src = path.startsWith('/') || /^https?:\/\//.test(path) ? path : `/${path}`

  return (
    <button
      type="button"
      className="product-thumb-action"
      onClick={(event) => onPreview({ src, label, trigger: event.currentTarget })}
      aria-label={`Perbesar foto ${label}`}
      title={`Perbesar foto ${label}`}
    >
      <Image
        width={38}
        height={38}
        src={src}
        className="product-thumb"
        style={{ objectFit: 'cover' }}
        onError={() => setFailed(true)}
        preview={false}
        alt={`Foto ${label}`}
      />
    </button>
  )
}

function ProductThumbs({
  front,
  side,
  onPreview,
}: {
  front: unknown
  side: unknown
  onPreview: (photo: PreviewPhoto) => void
}) {
  const frontPath = typeof front === 'string' && front ? front : null
  const sidePath = typeof side === 'string' && side ? side : null

  if (!frontPath && !sidePath) {
    return (
      <div className="product-thumbs">
        <ProductImage path={null} label="produk" onPreview={onPreview} />
      </div>
    )
  }

  return (
    <div className="product-thumbs">
      <ProductImage
        key={frontPath ? `front:${frontPath}` : 'front:empty'}
        path={frontPath}
        label="depan"
        onPreview={onPreview}
      />
      <ProductImage
        key={sidePath ? `side:${sidePath}` : 'side:empty'}
        path={sidePath}
        label="samping"
        onPreview={onPreview}
      />
    </div>
  )
}

function PhotoStatus({ complete }: { complete: boolean }) {
  return (
    <span className={`photo-status${complete ? ' photo-status--complete' : ''}`}>
      <span className="photo-status__dot" aria-hidden="true" />
      {complete ? 'Foto lengkap' : 'Foto belum lengkap'}
    </span>
  )
}

const shapeLabels: Record<string, string> = {
  box: 'Kotak',
  cylinder: 'Tabung',
  sphere: 'Bola',
  irregular: 'Tidak beraturan',
}

function formatNumber(value: unknown) {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? String(Math.round(parsed * 100) / 100) : '0'
}

function productShapeSummary(row: Row) {
  const shape = typeof row.shape === 'string' ? row.shape : ''
  if (shape === 'cylinder') {
    return `Tabung: diameter ${formatNumber(row.diameter_cm)} cm, tinggi ${formatNumber(
      row.height_cm
    )} cm`
  }
  if (shape === 'sphere') {
    return `Bola: diameter ${formatNumber(row.diameter_cm)} cm`
  }
  const dimensions = `${formatNumber(row.length_cm)} x ${formatNumber(
    row.width_cm
  )} x ${formatNumber(row.height_cm)} cm`
  return `${shape && shapeLabels[shape] ? shapeLabels[shape] : 'Kotak'}: ${dimensions}`
}

function MasterTable({
  rows,
  columns,
  loading,
  error,
  search,
  mobileCard,
  emptyTitle,
  virtual = false,
}: {
  rows: Row[]
  columns: ColumnsType<Row>
  loading: boolean
  error: Error | null
  search: string
  mobileCard: (row: Row) => React.ReactNode
  emptyTitle: string
  virtual?: boolean
}) {
  const filtered = useMemo(() => {
    if (!search.trim()) return rows
    const needle = search.toLowerCase()
    return rows.filter((row) =>
      Object.values(row).some((value) =>
        (Array.isArray(value) ? JSON.stringify(value) : String(value ?? ''))
          .toLowerCase()
          .includes(needle)
      )
    )
  }, [rows, search])

  return (
    <DataTable
      rows={filtered}
      columns={columns}
      rowKey="id"
      loading={loading}
      error={error}
      isFiltered={Boolean(search.trim())}
      emptyTitle={emptyTitle}
      emptyDescription="Data akan tampil di sini setelah tersedia di master data."
      mobileCard={mobileCard}
      pageSize={10}
      virtual={virtual}
    />
  )
}

export default function MasterDataPage() {
  const page = usePage()
  const { message } = App.useApp()
  const queryClient = useQueryClient()
  const role = page.props.user?.role ?? ''
  const canAddVariant = ['superadmin', 'procurement'].includes(role)
  const [activeTab, setActiveTab] = useState('products')
  const [search, setSearch] = useState('')
  const [variantProduct, setVariantProduct] = useState<Row | null>(null)
  const [previewPhoto, setPreviewPhoto] = useState<PreviewPhoto | null>(null)
  const [variantForm] = Form.useForm<{ name: string; code?: string }>()
  const debouncedSearch = useDebouncedValue(search)

  const products = useMaster('products?include=images')
  const suppliers = useMaster('suppliers')
  const categories = useMaster('categories')
  const types = useMaster('types')
  const units = useMaster('units')

  const createVariant = useMutation({
    mutationFn: ({
      productId,
      values,
    }: {
      productId: string
      values: { name: string; code?: string }
    }) => apiSend('POST', `/api/master/products/${productId}/variants`, values),
    onSuccess: async () => {
      message.success('Varian produk ditambahkan')
      setVariantProduct(null)
      variantForm.resetFields()
      await queryClient.invalidateQueries({ queryKey: ['master-data', 'products?include=images'] })
    },
    onError: (error: Error) => message.error(error.message),
  })

  const productVariants = (row: Row) =>
    Array.isArray(row.variants)
      ? (row.variants as { id?: string; name: string; code?: string | null }[])
      : []

  function productVariantsText(row: Row) {
    const variants = productVariants(row)
    if (variants.length === 0) return '-'
    return variants
      .map((variant) => `${variant.name}${variant.code ? ` (${variant.code})` : ''}`)
      .join(', ')
  }

  const categoryName = (id: unknown) =>
    String(categories.data?.find((row) => row.id === id)?.name ?? '-')
  const typeName = (id: unknown) => String(types.data?.find((row) => row.id === id)?.name ?? '-')
  const unitName = (id: unknown) => String(units.data?.find((row) => row.id === id)?.name ?? '-')

  const productColumns: ColumnsType<Row> = [
    {
      title: 'Produk',
      key: 'name',
      width: 260,
      render: (_, row) => (
        <div className="product-cell">
          <ProductThumbs
            front={row.front_image_path}
            side={row.side_image_path}
            onPreview={setPreviewPhoto}
          />
          <div className="product-cell__text">
            <span className="product-cell__name">{String(row.name ?? '-')}</span>
            <span className="product-cell__meta">{String(row.code ?? '-')}</span>
          </div>
        </div>
      ),
    },
    {
      title: 'Kategori',
      key: 'category',
      width: 150,
      render: (_, row) => categoryName(row.category_id),
    },
    {
      title: 'Tipe',
      key: 'type',
      width: 150,
      render: (_, row) => typeName(row.type_id),
    },
    {
      title: 'Satuan',
      key: 'unit',
      width: 90,
      render: (_, row) => unitName(row.unit_id),
    },
    {
      title: 'Varian',
      key: 'variants',
      width: 220,
      render: (_, row) => (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
          <span className="muted">{productVariantsText(row)}</span>
          {canAddVariant && (
            <Button
              size="small"
              type="link"
              icon={<Plus size={14} />}
              onClick={() => {
                variantForm.resetFields()
                setVariantProduct(row)
              }}
            >
              Tambah
            </Button>
          )}
        </div>
      ),
    },
    {
      title: 'Bentuk & dimensi',
      key: 'shape_dimensions',
      width: 200,
      render: (_, row) => <span className="muted">{productShapeSummary(row)}</span>,
    },
    {
      title: 'Peruntukan',
      dataIndex: 'allocation',
      key: 'allocation',
      width: 130,
      render: (value) => value ?? '-',
    },
    {
      title: 'Volume (CBM)',
      dataIndex: 'cbm_per_unit',
      key: 'cbm_per_unit',
      align: 'right',
      width: 120,
      render: (value) => <span className="tabular">{Number(value ?? 0).toFixed(6)}</span>,
    },
    {
      title: 'Foto',
      key: 'photo_status',
      width: 160,
      render: (_, row) => (
        <PhotoStatus complete={Boolean(row.front_image_path && row.side_image_path)} />
      ),
    },
  ]

  const supplierColumns: ColumnsType<Row> = [
    {
      title: 'Supplier',
      key: 'name',
      width: 240,
      render: (_, row) => (
        <div className="product-cell__text">
          <span className="product-cell__name">{String(row.name ?? '-')}</span>
          <span className="product-cell__meta">{String(row.code ?? '-')}</span>
        </div>
      ),
    },
    { title: 'Kota', dataIndex: 'city', key: 'city', width: 140, render: (value) => value ?? '-' },
    {
      title: 'Mata uang',
      dataIndex: 'currency',
      key: 'currency',
      width: 100,
      render: (value) => value ?? '-',
    },
    {
      title: 'Alamat',
      dataIndex: 'address',
      key: 'address',
      render: (value) => value ?? '-',
    },
    {
      title: 'Deskripsi',
      dataIndex: 'description',
      key: 'description',
      render: (value) => value ?? '-',
    },
  ]

  const codeNameColumns: ColumnsType<Row> = [
    {
      title: 'Kode',
      dataIndex: 'code',
      key: 'code',
      width: 180,
      render: (value) => value ?? '-',
    },
    {
      title: 'Nama',
      dataIndex: 'name',
      key: 'name',
      render: (value) => value ?? '-',
    },
  ]

  const tabs = [
    {
      key: 'products',
      label: 'Produk',
      children: (
        <MasterTable
          rows={products.data ?? []}
          columns={productColumns}
          loading={products.isLoading}
          error={products.error as Error | null}
          search={debouncedSearch}
          emptyTitle="Belum ada produk"
          virtual
          mobileCard={(row) => (
            <>
              <div className="data-card__head">
                <div className="data-card__identity">
                  <span className="data-card__eyebrow">Produk</span>
                  <span className="data-card__title">{String(row.name ?? '-')}</span>
                  <span className="data-card__subtitle">{String(row.code ?? '-')}</span>
                </div>
                <ProductThumbs
                  front={row.front_image_path}
                  side={row.side_image_path}
                  onPreview={setPreviewPhoto}
                />
              </div>
              <div className="data-card__body">
                <div className="data-card__row">
                  <span className="label">Kategori</span>
                  <span className="value">{categoryName(row.category_id)}</span>
                </div>
                <div className="data-card__row">
                  <span className="label">Tipe / satuan</span>
                  <span className="value">
                    {typeName(row.type_id)} / {unitName(row.unit_id)}
                  </span>
                </div>
                <div className="data-card__row">
                  <span className="label">Bentuk & dimensi</span>
                  <span className="value">{productShapeSummary(row)}</span>
                </div>
                <div className="data-card__row">
                  <span className="label">Varian</span>
                  <span className="value">
                    {productVariantsText(row)}
                    {canAddVariant && (
                      <Button
                        size="small"
                        type="link"
                        icon={<Plus size={14} />}
                        onClick={() => {
                          variantForm.resetFields()
                          setVariantProduct(row)
                        }}
                      >
                        Tambah varian
                      </Button>
                    )}
                  </span>
                </div>
                <div className="data-card__row">
                  <span className="label">Volume per unit (CBM)</span>
                  <span className="value">{Number(row.cbm_per_unit ?? 0).toFixed(6)}</span>
                </div>
                <div className="data-card__row">
                  <span className="label">Foto</span>
                  <span className="value">
                    <PhotoStatus complete={Boolean(row.front_image_path && row.side_image_path)} />
                  </span>
                </div>
              </div>
            </>
          )}
        />
      ),
    },
    {
      key: 'categories',
      label: 'Kategori',
      children: (
        <MasterTable
          rows={categories.data ?? []}
          columns={codeNameColumns}
          loading={categories.isLoading}
          error={categories.error as Error | null}
          search={debouncedSearch}
          emptyTitle="Belum ada kategori"
          mobileCard={(row) => (
            <>
              <div className="data-card__head">
                <div className="data-card__identity">
                  <span className="data-card__eyebrow">Kategori produk</span>
                  <span className="data-card__title">{String(row.name ?? '-')}</span>
                  <span className="data-card__subtitle">{String(row.code ?? '-')}</span>
                </div>
              </div>
            </>
          )}
        />
      ),
    },
    {
      key: 'types',
      label: 'Tipe',
      children: <ProductTypePanel search={debouncedSearch} />,
    },
    {
      key: 'units',
      label: 'Satuan',
      children: <UnitPanel search={debouncedSearch} />,
    },
    {
      key: 'locations',
      label: 'Lokasi',
      children: <LocationsPanel search={debouncedSearch} />,
    },
    {
      key: 'warehouses',
      label: 'Gudang',
      children: <WarehousePanel search={debouncedSearch} />,
    },
    {
      key: 'persons',
      label: 'Orang',
      children: <PersonsPanel search={debouncedSearch} />,
    },
    {
      key: 'divisions',
      label: 'Divisi',
      children: <DivisionPanel search={debouncedSearch} />,
    },
    {
      key: 'suppliers',
      label: 'Supplier',
      children: (
        <MasterTable
          rows={suppliers.data ?? []}
          columns={supplierColumns}
          loading={suppliers.isLoading}
          error={suppliers.error as Error | null}
          search={debouncedSearch}
          emptyTitle="Belum ada supplier"
          mobileCard={(row) => (
            <>
              <div className="data-card__head">
                <div className="data-card__identity">
                  <span className="data-card__eyebrow">Supplier</span>
                  <span className="data-card__title">{String(row.name ?? '-')}</span>
                  <span className="data-card__subtitle">{String(row.code ?? '-')}</span>
                </div>
              </div>
              <div className="data-card__body">
                <div className="data-card__row">
                  <span className="label">Kota</span>
                  <span className="value">{String(row.city ?? '-')}</span>
                </div>
                <div className="data-card__row">
                  <span className="label">Mata uang</span>
                  <span className="value">{String(row.currency ?? '-')}</span>
                </div>
                <div className="data-card__row">
                  <span className="label">Alamat</span>
                  <span className="value">{String(row.address ?? '-')}</span>
                </div>
              </div>
            </>
          )}
        />
      ),
    },
    {
      key: 'supplier-contacts',
      label: 'Kontak supplier',
      children: <SupplierContactsPanel search={debouncedSearch} />,
    },
    {
      key: 'calculation-templates',
      label: 'Template hitung',
      children: <CalculationTemplatesPanel search={debouncedSearch} />,
    },
    {
      key: 'calculation-items',
      label: 'Item hitung',
      children: <CalculationItemsPanel search={debouncedSearch} />,
    },
    {
      key: 'calculation-operands',
      label: 'Operand hitung',
      children: <CalculationOperandsPanel search={debouncedSearch} />,
    },
    {
      key: 'requests',
      label: 'Pengajuan',
      children: <MasterDataRequestPanel search={debouncedSearch} />,
    },
  ]

  const active = tabs.find((tab) => tab.key === activeTab) ?? tabs[0]

  function closePreview() {
    const trigger = previewPhoto?.trigger
    setPreviewPhoto(null)
    if (trigger?.isConnected) {
      window.requestAnimationFrame(() => trigger.focus())
    }
  }

  return (
    <Page
      wide
      title="Data Master"
      description="Kelola data produk, supplier, gudang, dan referensi lain. Perubahan produk dan supplier baru masuk lewat Pengajuan."
    >
      <FilterBar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari di tab aktif"
        activeCount={search ? 1 : 0}
        onReset={() => setSearch('')}
      />

      <div className="master-categories">
        <label className="field-label" htmlFor="master-category-select">
          Kategori data
        </label>
        <Select
          id="master-category-select"
          showSearch
          optionFilterProp="label"
          value={activeTab}
          onChange={(value) => {
            setActiveTab(value)
            setSearch('')
          }}
          options={tabs.map((tab) => ({ value: tab.key, label: tab.label }))}
          style={{ width: 'min(360px, 100%)' }}
          aria-label="Pilih kategori data master"
        />
      </div>
      {active.children}
      <Modal
        title={`Tambah varian${variantProduct ? ` - ${String(variantProduct.name ?? '')}` : ''}`}
        open={Boolean(variantProduct)}
        onCancel={() => setVariantProduct(null)}
        onOk={() => variantForm.submit()}
        okText="Simpan varian"
        cancelText="Batal"
        confirmLoading={createVariant.isPending}
        destroyOnHidden
        width={480}
        className="app-modal"
      >
        <Form
          form={variantForm}
          layout="vertical"
          onFinish={(values) => {
            if (!variantProduct) return
            createVariant.mutate({ productId: variantProduct.id, values })
          }}
        >
          <Form.Item
            name="name"
            label="Nama varian"
            rules={[{ required: true, message: 'Isi nama varian.' }]}
          >
            <Input maxLength={120} placeholder="Contoh: Merah" />
          </Form.Item>
          <Form.Item name="code" label="Kode varian (opsional)">
            <Input maxLength={120} placeholder="Contoh: MERAH" />
          </Form.Item>
        </Form>
      </Modal>
      {previewPhoto && (
        <Image
          key={previewPhoto.src}
          style={{ display: 'none' }}
          src={previewPhoto.src}
          alt={`Foto ${previewPhoto.label}`}
          preview={{
            open: true,
            onOpenChange: (visible) => {
              if (!visible) closePreview()
            },
            afterOpenChange: (visible) => {
              if (!visible) closePreview()
            },
            closeIcon: (
              <>
                <X size={20} aria-hidden="true" />
                <span className="sr-only">Tutup foto</span>
              </>
            ),
            actionsRender: (node) =>
              localizePreviewActions(node as ReactElement<{ children?: ReactNode }>),
          }}
        />
      )}
    </Page>
  )
}

MasterDataPage.layout = [AppLayout]
