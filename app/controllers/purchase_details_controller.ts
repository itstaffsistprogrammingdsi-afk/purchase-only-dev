import type { HttpContext } from '@adonisjs/core/http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import PurchasePolicy from '#policies/purchase_policy'
import PurchaseDetailService from '#services/purchase_detail_service'
import CapturePhotoService from '#services/capture_photo_service'
import { purchaseDetailMeasurementValidator } from '#validators/purchase_detail_measurement'

export default class PurchaseDetailsController {
  async show({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    const detail = await PurchaseDetailService.detail(params.id)
    return response.ok(detail)
  }

  async fieldPhoto({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('viewPurchaseDetail')
    const relativePath = await PurchaseDetailService.fieldPhotoPath(params.id, params.photoId)
    if (!relativePath) return response.notFound({ error: 'Foto lapangan tidak ditemukan.' })

    let absolutePath: string
    try {
      absolutePath = CapturePhotoService.absolutePath(relativePath)
    } catch {
      return response.notFound({ error: 'File foto lapangan tidak ditemukan.' })
    }
    const fileStat = await stat(absolutePath).catch(() => null)
    if (!fileStat?.isFile()) {
      return response.notFound({ error: 'File foto lapangan tidak ditemukan.' })
    }
    const contentType = CapturePhotoService.mimeType(absolutePath)
    if (!contentType) {
      return response.status(415).send({ error: 'Tipe foto lapangan tidak didukung.' })
    }

    response.header('Content-Type', contentType)
    response.header('Cache-Control', 'private, max-age=300')
    return response.stream(createReadStream(absolutePath), () => ['Gambar tidak dapat dibaca', 500])
  }

  async measure({ params, request, bouncer, response, auth }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('measureWarehouse')
    const payload = await request.validateUsing(purchaseDetailMeasurementValidator)
    const result = await PurchaseDetailService.recordWarehouseMeasurement(
      auth.user!,
      params.id,
      payload
    )
    return response.ok(result)
  }
}
