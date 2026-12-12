import type { MultipartFile } from '@adonisjs/core/bodyparser'
import { mkdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import Image from '#models/image'
import { ImageOwnerType } from '#types/enums'
import { resolveUploadPath } from '#services/upload_path'

export class ImageError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

const OWNER_TYPE = ImageOwnerType.purchase_detail_movement

export default class ImageService {
  static async save(file: MultipartFile, ownerId: string) {
    const fileName = `${ownerId}_${crypto.randomUUID()}.${file.extname || 'bin'}`
    const folder = resolveUploadPath(OWNER_TYPE)

    await mkdir(folder, { recursive: true })
    await file.move(folder, { name: fileName })

    return Image.create({
      ownerType: OWNER_TYPE,
      ownerId,
      path: `uploads/${OWNER_TYPE}/${fileName}`,
      role: 'other',
      sortOrder: 0,
      isPrimary: false,
    })
  }

  static list(ownerId: string) {
    return Image.query()
      .where('ownerType', OWNER_TYPE)
      .where('ownerId', ownerId)
      .orderBy('createdAt', 'asc')
  }

  static async delete(image: Image) {
    const relativePath = image.path.replace(/^uploads\//, '')
    const absolutePath = join(resolveUploadPath(), relativePath)

    await unlink(absolutePath).catch(() => undefined)
    await image.delete()
  }

  static async deleteByOwner(ownerId: string) {
    const images = await this.list(ownerId)
    for (const image of images) {
      await this.delete(image)
    }
  }
}
