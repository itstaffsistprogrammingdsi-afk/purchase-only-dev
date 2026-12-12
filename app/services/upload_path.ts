import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { isAbsolute, join } from 'node:path'

/**
 * UPLOAD_PATH may be relative to the app root (development) or absolute
 * (persistent volume). Do not use app.makePath for absolute paths.
 */
export function resolveUploadPath(...parts: string[]) {
  const basePath = env.get('UPLOAD_PATH') ?? 'public/uploads'
  return isAbsolute(basePath) ? join(basePath, ...parts) : app.makePath(join(basePath, ...parts))
}
