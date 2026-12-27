import { useEffect, useRef, useState } from 'react'
import { App, Button, DatePicker, Drawer, Form, Image as AntImage, Select, Upload } from 'antd'
import type { RcFile, UploadFile } from 'antd/es/upload/interface'
import { Camera, Plus } from 'lucide-react'
import dayjs, { type Dayjs } from 'dayjs'
import { useConfirmAction } from '~/components/confirm_action'
import { apiGet, apiSend, apiUpload } from '~/lib/api'
import { saveRecentCaptureToGallery } from '~/lib/device_gallery'
import { useMediaQuery } from '~/lib/hooks'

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
  const mobile = useMediaQuery('(max-width: 1023px)')
  const confirm = useConfirmAction()
  const [form] = Form.useForm<FormValues>()
  const [fileList, setFileList] = useState<UploadFile[]>([])
  const [saving, setSaving] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewImage, setPreviewImage] = useState('')
  const [attemptedSubmit, setAttemptedSubmit] = useState(false)
  const cameraInputRef = useRef<HTMLInputElement>(null)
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
            url: `/api/images/${image.id}/file`,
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

  function handleRemove(file: UploadFile) {
    setFileList((current) => current.filter((item) => item.uid !== file.uid))
    return false
  }

  function fileError(file: File) {
    if (!ALLOWED_EXTENSIONS.includes(extensionOf(file.name))) {
      return 'Gambar harus JPG, JPEG, PNG, atau WebP'
    }
    if (file.size > MAX_SIZE) return 'Ukuran gambar maksimal 10 MB'
    if (fileList.length >= MAX_FILES) return `Maksimal ${MAX_FILES} gambar`
    return null
  }

  function beforeUpload(file: File) {
    const error = fileError(file)
    if (error) {
      message.error(error)
      return Upload.LIST_IGNORE
    }
    saveRecentCaptureToGallery(file, 'bukti-pembelian')
    return false
  }

  function handleCameraFile(file: File | undefined) {
    if (!file) return
    const error = fileError(file)
    if (error) {
      message.error(error)
      return
    }
    const uid = `camera-${Date.now()}-${file.name}`
    const rcFile = Object.assign(file, { uid }) as RcFile
    setFileList((current) => [
      ...current,
      {
        uid,
        name: file.name,
        status: 'done',
        originFileObj: rcFile,
        url: URL.createObjectURL(file),
      },
    ])
    saveRecentCaptureToGallery(file, 'bukti-pembelian')
    message.info('Foto disimpan ke perangkat; salinannya masuk galeri HP.')
  }

  async function handleSubmit() {
    setAttemptedSubmit(true)
    if (!detail) {
      message.error('Detail pembelian tidak ditemukan')
      return
    }

    const values = await form.validateFields().catch(() => null)
    if (!values) return

    if (fileList.length < 1) {
      message.error('Minimal unggah 1 foto bukti pergerakan')
      return
    }

    setSaving(true)

    try {
      const formData = new FormData()
      formData.append('locationId', values.locationId)
      formData.append('date', values.date.format('YYYY-MM-DD'))

      if (movement) {
        const keepImageIds = fileList.filter((file) => !file.originFileObj).map((file) => file.uid)
        formData.append('keepImageIds', JSON.stringify(keepImageIds))
      } else {
        formData.append('purchaseDetailId', detail.id)
      }

      for (const file of fileList) {
        if (file.originFileObj) {
          formData.append('files', file.originFileObj)
        }
      }

      if (movement) {
        await apiUpload(`/api/purchase-tracking/movements/${movement.id}`, formData, 'PUT')
      } else {
        await apiUpload('/api/purchase-tracking/movements', formData)
      }

      message.success(movement ? 'Pergerakan diperbarui' : 'Pergerakan ditambahkan')
      onSaved()
      onClose()
    } catch (error) {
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
    ? `${detail.purchase.purchaseNumber}/${detail.code ?? '-'}`
    : (detail?.code ?? 'Detail pembelian')

  return (
    <>
      <Drawer
        title={title}
        open={open}
        onClose={onClose}
        size={mobile ? '100%' : 520}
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
            validateStatus={attemptedSubmit && fileList.length < 1 ? 'error' : undefined}
            help={
              fileList.length < 1
                ? attemptedSubmit
                  ? 'Minimal unggah 1 foto bukti pergerakan'
                  : 'Wajib 1 foto bukti, maksimal 8 foto'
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
                  <div style={{ marginTop: 6 }}>Unggah</div>
                </button>
              )}
            </Upload>
            <div className="upload-camera-row">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                style={{ display: 'none' }}
                onChange={(event) => {
                  handleCameraFile(event.target.files?.[0])
                  event.target.value = ''
                }}
              />
              <Button
                icon={<Camera size={16} />}
                onClick={() => cameraInputRef.current?.click()}
                disabled={saving || fileList.length >= MAX_FILES}
              >
                Ambil foto
              </Button>
              <span className="upload-camera-hint">
                Di Android, foto yang baru diambil disalin ke galeri HP.
              </span>
            </div>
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
