import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { isAbsolute, join } from 'node:path'

/**
 * UPLOAD_PATH may be relative to the app root (development) or absolute
 * (persistent volume). Do not use app.makePath for absolute paths.
 *
 * Proof images live outside the public directory on purpose. They are served
 * through an authenticated controller, not by the static file middleware.
 */
export function resolveUploadPath(...parts: string[]) {
  const basePath = env.get('UPLOAD_PATH') ?? 'storage/uploads'
  return isAbsolute(basePath) ? join(basePath, ...parts) : app.makePath(join(basePath, ...parts))
}
