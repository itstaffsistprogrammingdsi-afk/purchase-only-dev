import type { HttpContext } from '@adonisjs/core/http'
import Image from '#models/image'
import PurchaseDetailMovement from '#models/purchase_detail_movement'
import PurchasePolicy from '#policies/purchase_policy'
import ImageService, { ImageError } from '#services/image_service'
import { ImageOwnerType } from '#types/enums'

const OWNER_TYPE = ImageOwnerType.purchase_detail_movement
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function assertMovement(ownerId: string) {
  if (!UUID_PATTERN.test(ownerId)) {
    throw new ImageError('Owner gambar tidak valid')
  }

  const movement = await PurchaseDetailMovement.find(ownerId)
  if (!movement) {
    throw new ImageError('Pergerakan tidak ditemukan', 404)
  }

  return movement
}

export default class ImagesController {
  async index({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const ownerType = String(request.input('ownerType', ''))
    const ownerId = String(request.input('ownerId', ''))

    if (ownerType !== OWNER_TYPE) {
      throw new ImageError('Owner type tidak didukung')
    }

    await assertMovement(ownerId)
    return response.ok(await ImageService.list(ownerId))
  }

  async store({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const ownerType = String(request.input('ownerType', ''))
    const ownerId = String(request.input('ownerId', ''))

    if (ownerType !== OWNER_TYPE) {
      throw new ImageError('Owner type tidak didukung')
    }

    await assertMovement(ownerId)

    const file = request.file('file', {
      size: '10mb',
      extnames: ['jpg', 'jpeg', 'png', 'webp'],
    })

    if (!file) {
      throw new ImageError('File bukti wajib diunggah')
    }

    if (!file.isValid) {
      throw new ImageError(file.errors[0]?.message ?? 'File bukti tidak valid')
    }

    const image = await ImageService.save(file, ownerId)
    return response.created(image)
  }

  async destroy({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const image = await Image.find(params.id)
    if (!image || image.ownerType !== OWNER_TYPE) {
      throw new ImageError('Gambar tidak ditemukan', 404)
    }

    await ImageService.delete(image)
    return response.noContent()
  }
}
