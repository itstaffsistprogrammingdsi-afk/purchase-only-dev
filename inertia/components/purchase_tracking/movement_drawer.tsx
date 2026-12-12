import { useEffect, useState } from 'react'
import { App, Button, DatePicker, Drawer, Form, Image as AntImage, Select, Upload } from 'antd'
import type { UploadFile } from 'antd'
import { Plus } from 'lucide-react'
import dayjs, { type Dayjs } from 'dayjs'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, apiUpload } from '~/lib/api'

export type TrackingLocation = {
  id: string
  name: string
  type: string
}

export type TrackingMovement = {
  id: string
  date: string | null
  locationId: string
  location: TrackingLocation | null
}

export type TrackingDetail = {
  id: string
  code: string | null
  purchase: { purchaseNumber: string; batchNumber?: string | null } | null
  product: { name: string; code: string; unit?: { name: string } | null } | null
}

type ImageRow = {
  id: string
  path: string
}

type Props = {
  open: boolean
  detail: TrackingDetail | null
  movement: TrackingMovement | null
  locations: TrackingLocation[]
  onClose: () => void
  onSaved: () => void
}

type FormValues = {
  date: Dayjs
  locationId: string
}

const MAX_FILES = 8
const MAX_SIZE = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']

function extensionOf(name: string) {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function getBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = reject
  })
}

export default function MovementDrawer({
  open,
  detail,
  movement,
  locations,
  onClose,
  onSaved,
}: Props) {
  const { message } = App.useApp()
  const confirm = useConfirmAction()
  const [form] = Form.useForm<FormValues>()
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [saving, setSaving] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewImage, setPreviewImage] = useState('')
  const movementId = movement?.id

  useEffect(() => {
    if (!open || !movementId) return

    let cancelled = false
    apiGet<ImageRow[]>(`/api/images?ownerType=purchase_detail_movement&ownerId=${movementId}`)
      .then((images) => {
        if (cancelled) return
        setFileList(
          images.map((image) => ({
            uid: image.id,
            name: image.path.split('/').pop() ?? image.path,
            status: 'done',
            url: `/${image.path}`,
          }))
        )
      })
      .catch((error: Error) => {
        if (!cancelled) message.error(error.message)
      })

    return () => {
      cancelled = true
    }
  }, [open, movementId, message])

  async function handlePreview(file: UploadFile) {
    let source = file.url
    if (!source && file.originFileObj) {
      source = await getBase64(file.originFileObj)
    }
    if (source) {
      setPreviewImage(source)
      setPreviewOpen(true)
    }
  }

  async function handleRemove(file: UploadFile) {
    if (file.url) {
      try {
        await apiSend('DELETE', `/api/images/${file.uid}`)
      } catch (error) {
        message.error(error instanceof Error ? error.message : 'Gagal menghapus gambar')
        return false
      }
    }

    setFileList((current) => current.filter((item) => item.uid !== file.uid))
    return false
  }

  function beforeUpload(file: File) {
    if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      message.error('Gambar harus JPG, JPEG, PNG, atau WebP')
      return Upload.LIST_IGNORE
    }
    if (file.size > MAX_SIZE) {
      message.error('Ukuran gambar maksimal 10 MB')
      return Upload.LIST_IGNORE
    }
    if (fileList.length >= MAX_FILES) {
      message.error(`Maksimal ${MAX_FILES} gambar`)
      return Upload.LIST_IGNORE
    }
    return false
  }

  async function uploadPending(id: string) {
    const pending = fileList.filter((file) => file.originFileObj)
    for (const file of pending) {
      const formData = new FormData()
      formData.append('ownerType', 'purchase_detail_movement')
      formData.append('ownerId', id)
      formData.append('file', file.originFileObj as File)
      await apiUpload('/api/images', formData)
    }
  }

  async function handleSubmit() {
    if (!detail) {
      message.error('Detail pembelian tidak ditemukan')
      return
    }

    const values = await form.validateFields().catch(() => null)
    if (!values) return

    if (fileList.length < 1) {
      message.error('Minimal upload 1 gambar bukti pergerakan')
      return
    }

    setSaving(true)
    let createdId: string | null = null

    try {
      let targetMovementId = movement?.id

      if (movement) {
        await apiSend('PUT', `/api/purchase-tracking/movements/${movement.id}`, {
          locationId: values.locationId,
          date: values.date.format('YYYY-MM-DD'),
        })
      } else {
        const created = await apiSend<{ id: string }>('POST', '/api/purchase-tracking/movements', {
          purchaseDetailId: detail.id,
          locationId: values.locationId,
          date: values.date.format('YYYY-MM-DD'),
        })
        createdId = created.id
        targetMovementId = created.id
      }

      if (!targetMovementId) {
        throw new Error('Pergerakan tidak tersimpan')
      }

      await uploadPending(targetMovementId)
      message.success(movement ? 'Pergerakan diperbarui' : 'Pergerakan ditambahkan')
      onSaved()
      onClose()
    } catch (error) {
      if (createdId) {
        await apiSend('DELETE', `/api/purchase-tracking/movements/${createdId}`).catch(
          () => undefined
        )
      }
      message.error(error instanceof Error ? error.message : 'Gagal menyimpan pergerakan')
    } finally {
      setSaving(false)
    }
  }

  function handleDelete() {
    if (!movement) return

    confirm({
      title: 'Hapus pergerakan ini?',
      description: 'Pergerakan dan seluruh foto buktinya akan dihapus permanen.',
      okText: 'Hapus pergerakan',
      danger: true,
      onConfirm: async () => {
        try {
          await apiSend('DELETE', `/api/purchase-tracking/movements/${movement.id}`)
          message.success('Pergerakan dihapus')
          onSaved()
          onClose()
        } catch (error) {
          message.error(error instanceof Error ? error.message : 'Gagal menghapus pergerakan')
        }
      },
    })
  }

  const title = movement ? 'Ubah pergerakan' : 'Tambah pergerakan'
  const label = detail?.purchase?.purchaseNumber
    ? `${detail.purchase.purchaseNumber}/${detail.code ?? '—'}`
    : (detail?.code ?? 'Detail pembelian')

  return (
    <>
      <Drawer
        title={title}
        open={open}
        onClose={onClose}
        size={520}
        destroyOnHidden
        className="app-drawer"
        footer={
          <div className="drawer-sticky-footer">
            <Button onClick={onClose} disabled={saving}>
              Batal
            </Button>
            {movement && (
              <Button danger onClick={handleDelete} disabled={saving}>
                Hapus
              </Button>
            )}
            <Button type="primary" loading={saving} onClick={handleSubmit}>
              Simpan
            </Button>
          </div>
        }
      >
        <p className="muted" style={{ marginTop: 0 }}>
          {label} · {detail?.product?.name ?? 'Produk'}
        </p>

        <Form
          form={form}
          layout="vertical"
          initialValues={{
            date: movement?.date ? dayjs(movement.date) : dayjs(),
            locationId: movement?.locationId,
          }}
        >
          <Form.Item
            name="locationId"
            label="Lokasi"
            rules={[{ required: true, message: 'Pilih lokasi.' }]}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Pilih lokasi pergerakan"
              options={locations.map((location) => ({
                value: location.id,
                label: location.name,
              }))}
            />
          </Form.Item>

          <Form.Item
            name="date"
            label="Tanggal"
            rules={[{ required: true, message: 'Pilih tanggal.' }]}
          >
            <DatePicker style={{ width: '100%' }} format="DD/MM/YYYY" />
          </Form.Item>

          <Form.Item
            label="Foto bukti"
            required
            validateStatus={fileList.length < 1 ? 'error' : undefined}
            help={
              fileList.length < 1
                ? 'Minimal upload 1 gambar bukti pergerakan'
                : `${fileList.length}/${MAX_FILES} gambar`
            }
          >
            <Upload
              listType="picture-card"
              fileList={fileList}
              accept=".jpg,.jpeg,.png,.webp"
              maxCount={MAX_FILES}
              beforeUpload={beforeUpload}
              onChange={({ fileList: next }) => setFileList(next)}
              onRemove={handleRemove}
              onPreview={handlePreview}
            >
              {fileList.length >= MAX_FILES ? null : (
                <button type="button" style={{ border: 0, background: 'none' }}>
                  <Plus size={18} />
                  <div style={{ marginTop: 6 }}>Upload</div>
                </button>
              )}
            </Upload>
          </Form.Item>
        </Form>
      </Drawer>

      {previewImage && (
        <AntImage
          style={{ display: 'none' }}
          src={previewImage}
          preview={{
            open: previewOpen,
            onOpenChange: (visible) => setPreviewOpen(visible),
            afterOpenChange: (visible) => !visible && setPreviewImage(''),
          }}
        />
      )}
    </>
  )
}
