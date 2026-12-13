import type { HttpContext } from '@adonisjs/core/http'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import Image from '#models/image'
import PurchaseDetailMovement from '#models/purchase_detail_movement'
import PurchasePolicy from '#policies/purchase_policy'
import ImageService, { ImageError } from '#services/image_service'
import { MAX_MOVEMENT_IMAGES } from '#services/purchase_tracking_service'
import { ImageOwnerType } from '#types/enums'

const OWNER_TYPE = ImageOwnerType.purchase_detail_movement
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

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

  async file({ params, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const image = await Image.find(params.id)
    if (!image || image.ownerType !== OWNER_TYPE) {
      throw new ImageError('Gambar tidak ditemukan', 404)
    }

    await assertMovement(image.ownerId)

    const absolutePath = ImageService.absolutePath(image)
    const fileStat = await stat(absolutePath).catch(() => null)
    if (!fileStat?.isFile()) {
      throw new ImageError('File gambar tidak ditemukan', 404)
    }

    const contentType = MIME_BY_EXTENSION[extname(absolutePath).toLowerCase()]
    if (!contentType) {
      throw new ImageError('Tipe gambar tidak didukung', 422)
    }

    response.header('Content-Type', contentType)
    response.header('Cache-Control', 'private, max-age=60')
    return response.stream(createReadStream(absolutePath), () => ['Gambar tidak dapat dibaca', 500])
  }

  async store({ request, bouncer, response }: HttpContext) {
    await bouncer.with(PurchasePolicy).authorize('manageTracking')

    const ownerType = String(request.input('ownerType', ''))
    const ownerId = String(request.input('ownerId', ''))

    if (ownerType !== OWNER_TYPE) {
      throw new ImageError('Owner type tidak didukung')
    }

    await assertMovement(ownerId)

    if ((await ImageService.count(ownerId)) >= MAX_MOVEMENT_IMAGES) {
      throw new ImageError(`Maksimal ${MAX_MOVEMENT_IMAGES} gambar per movement`)
    }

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

    await assertMovement(image.ownerId)

    if ((await ImageService.count(image.ownerId)) <= 1) {
      throw new ImageError('Minimal 1 gambar bukti per movement')
    }

    await ImageService.delete(image)
    return response.noContent()
  }
}
