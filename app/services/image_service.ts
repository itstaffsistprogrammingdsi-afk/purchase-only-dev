import type { MultipartFile } from '@adonisjs/core/bodyparser'
import app from '@adonisjs/core/services/app'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join, resolve, sep } from 'node:path'
import type { QueryClientContract } from '@adonisjs/lucid/types/database'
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
const LEGACY_PREFIX = 'uploads/'

export default class ImageService {
  static async save(file: MultipartFile, ownerId: string, client?: QueryClientContract) {
    const fileName = `${ownerId}_${crypto.randomUUID()}.${file.extname || 'bin'}`
    const folder = resolveUploadPath(OWNER_TYPE)
    const absolutePath = join(folder, fileName)

    await mkdir(folder, { recursive: true })
    await file.move(folder, { name: fileName })

    try {
      const content = await readFile(absolutePath)
      return await Image.create(
        {
          ownerType: OWNER_TYPE,
          ownerId,
          path: `${OWNER_TYPE}/${fileName}`,
          role: 'other',
          sortOrder: 0,
          isPrimary: false,
          contentSha256: createHash('sha256').update(content).digest('hex'),
          perceptualHash: this.fingerprint(content),
        },
        client ? { client } : undefined
      )
    } catch (error) {
      await unlink(absolutePath).catch(() => undefined)
      throw error
    }
  }

  static fingerprint(content: Buffer) {
    const buckets = new Array<number>(64).fill(0)
    const counts = new Array<number>(64).fill(0)
    for (const [index, byte] of content.entries()) {
      const bucket = index % 64
      buckets[bucket] += byte
      counts[bucket] += 1
    }
    return buckets
      .map((value, index) => (counts[index] > 0 && value / counts[index] >= 128 ? '1' : '0'))
      .join('')
  }

  static list(ownerId: string, client?: QueryClientContract) {
    return Image.query(client ? { client } : undefined)
      .where('ownerType', OWNER_TYPE)
      .where('ownerId', ownerId)
      .orderBy('createdAt', 'asc')
  }

  static async count(ownerId: string, client?: QueryClientContract) {
    const row = await Image.query(client ? { client } : undefined)
      .where('ownerType', OWNER_TYPE)
      .where('ownerId', ownerId)
      .count('* as total')
      .first()

    return Number((row?.$extras as { total?: string | number } | undefined)?.total ?? 0)
  }

  /**
   * Resolve both new paths (relative to UPLOAD_PATH) and legacy paths that were
   * stored under public/uploads before proof images moved outside public.
   */
  static absolutePath(image: Image | string) {
    const relativePath = typeof image === 'string' ? image : image.path
    const root = relativePath.startsWith(LEGACY_PREFIX)
      ? app.makePath('public')
      : resolveUploadPath()
    const absolutePath = resolve(root, relativePath)

    if (absolutePath !== root && !absolutePath.startsWith(`${root}${sep}`)) {
      throw new ImageError('Path gambar tidak valid')
    }

    return absolutePath
  }

  static async unlink(image: Image | string) {
    await unlink(this.absolutePath(image)).catch(() => undefined)
  }

  static async unlinkPaths(paths: string[]) {
    await Promise.all(paths.map((path) => unlink(path).catch(() => undefined)))
  }

  static async delete(image: Image) {
    await image.delete()
    await this.unlink(image)
  }

  static async deleteByOwner(ownerId: string) {
    const images = await this.list(ownerId)
    for (const image of images) {
      await this.delete(image)
    }
  }
}
