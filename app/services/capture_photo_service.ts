import type { MultipartFile } from '@adonisjs/core/bodyparser'
import db from '@adonisjs/lucid/services/db'
import { createHash } from 'node:crypto'
import { mkdir, readFile, unlink } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { resolveUploadPath } from '#services/upload_path'

const FOLDER = 'purchasing-capture'
const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export class CapturePhotoError extends Error {
  constructor(
    message: string,
    public status: number = 422
  ) {
    super(message)
  }
}

export default class CapturePhotoService {
  static async save(file: MultipartFile, photoId: string, itemId: string, side: string) {
    const folder = resolveUploadPath(FOLDER)
    await mkdir(folder, { recursive: true })

    const extension = file.extname || 'jpg'
    const fileName = `${photoId}-${crypto.randomUUID()}.${extension}`
    const absolutePath = join(folder, fileName)
    await file.move(folder, { name: fileName })

    const sha256 = createHash('sha256')
      .update(await readFile(absolutePath))
      .digest('hex')
    const path = `${FOLDER}/${fileName}`

    try {
      const existing = await db.from('purchasing_capture_photos').where('id', photoId).first()

      if (existing) {
        if (existing.item_id !== itemId || existing.side !== side) {
          throw new CapturePhotoError('ID foto sudah dipakai oleh item atau sisi lain.', 409)
        }

        if (existing.sha256 === sha256) {
          await unlink(absolutePath).catch(() => undefined)
          return existing
        }

        const oldAbsolutePath = this.absolutePath(existing.path)
        await db
          .from('purchasing_capture_photos')
          .where('id', photoId)
          .update({ path, sha256, updated_at: new Date() })
        await unlink(oldAbsolutePath).catch(() => undefined)
      } else {
        await db.table('purchasing_capture_photos').insert({
          id: photoId,
          item_id: itemId,
          side,
          path,
          sha256,
        })
      }

      return await db.from('purchasing_capture_photos').where('id', photoId).firstOrFail()
    } catch (error) {
      await unlink(absolutePath).catch(() => undefined)
      throw error
    }
  }

  static absolutePath(relativePath: string) {
    const root = resolveUploadPath()
    const absolutePath = resolve(root, relativePath)
    if (absolutePath !== root && !absolutePath.startsWith(`${root}${sep}`)) {
      throw new CapturePhotoError('Path foto tidak valid.')
    }
    return absolutePath
  }

  static mimeType(path: string) {
    return MIME_BY_EXTENSION[extname(path).toLowerCase()] ?? null
  }

  static async remove(path: string) {
    await unlink(this.absolutePath(path)).catch(() => undefined)
  }
}
