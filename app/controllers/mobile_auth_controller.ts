import type { HttpContext } from '@adonisjs/core/http'
import User from '#models/user'
import { loginValidator } from '#validators/user'
import { UserRole } from '#types/enums'
import KeycloakService, { KeycloakError } from '#services/keycloak_service'
import { consumeMobileHandoff } from '#services/mobile_sso_service'

/**
 * Login untuk aplikasi lapangan (APK). Web tetap memakai sesi cookie lewat
 * SessionController; perangkat native memakai bearer token karena origin-nya
 * berbeda dan tidak bisa berbagi cookie.
 *
 * Pembatasan percobaan disimpan di memori proses. Cukup untuk satu instance
 * service; kalau nanti dijalankan multi-proses, pindahkan ke penyimpanan
 * bersama.
 */
const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 5
const attempts = new Map<string, { count: number; resetAt: number }>()

const allowedRoles: string[] = [UserRole.superadmin, UserRole.procurement]

function attemptKey(ip: string, username: string) {
  return `${ip}|${username.trim().toLowerCase()}`
}

function isLimited(key: string) {
  const now = Date.now()
  for (const [entryKey, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(entryKey)
  }

  const entry = attempts.get(key)
  return Boolean(entry && entry.resetAt > now && entry.count >= MAX_ATTEMPTS)
}

function recordFailure(key: string) {
  const now = Date.now()
  const entry = attempts.get(key)

  if (!entry || entry.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return
  }

  entry.count += 1
}

function serializeUser(user: User) {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
  }
}

export default class MobileAuthController {
  async login({ request, response }: HttpContext) {
    const { username, password } = await request.validateUsing(loginValidator)
    const key = attemptKey(request.ip(), username)

    if (isLimited(key)) {
      return response.tooManyRequests({
        error: 'Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.',
      })
    }

    try {
      let user: User
      if (KeycloakService.isEnabled()) {
        const config = KeycloakService.config()
        const tokens = await KeycloakService.passwordGrant(config, username, password)
        const claims = await KeycloakService.verifyIdToken(config, tokens.idToken, {
          expectedAudience: config.mobileClientId,
        })
        user = await KeycloakService.findLocalUser(config, claims)
      } else {
        user = await User.verifyCredentials(username, password)
      }

      if (!allowedRoles.includes(user.role)) {
        return response.forbidden({
          error: 'Akun ini tidak punya akses ke aplikasi pembelian lapangan.',
        })
      }

      attempts.delete(key)

      const deviceName = String(request.input('deviceName') ?? '')
        .trim()
        .slice(0, 100)

      const token = await User.accessTokens.create(user, ['*'], {
        name: deviceName || 'android',
        expiresIn: '90 days',
      })

      return response.ok({
        token: token.value!.release(),
        expiresAt: token.expiresAt?.toISOString() ?? null,
        user: serializeUser(user),
      })
    } catch (error) {
      if (error instanceof KeycloakError) {
        if (error.code === 'INVALID_CREDENTIALS') {
          recordFailure(key)
          return response.unauthorized({ error: 'Username atau password salah.' })
        }
        if (error.code === 'USERNAME_MISSING' || error.code === 'ROLE_UNKNOWN') {
          return response.forbidden({ error: error.message })
        }
        return response.serviceUnavailable({
          error: 'Layanan login Satu DSI sedang tidak tersedia. Coba lagi nanti.',
        })
      }
      if ((error as { code?: string }).code !== 'E_INVALID_CREDENTIALS') {
        throw error
      }

      recordFailure(key)
      return response.unauthorized({ error: 'Username atau password salah.' })
    }
  }

  async authConfig({ response }: HttpContext) {
    return response.ok({ keycloakEnabled: KeycloakService.isEnabled() })
  }

  async keycloakExchange({ request, response }: HttpContext) {
    const code = String(request.input('code') ?? '').trim()
    const codeVerifier = String(request.input('codeVerifier') ?? '').trim()
    const deviceName = String(request.input('deviceName') ?? '')
      .trim()
      .slice(0, 100)
    if (!code || !codeVerifier) {
      return response.badRequest({ error: 'Permintaan login Satu DSI tidak lengkap.' })
    }
    const userId = consumeMobileHandoff(code, codeVerifier)
    if (!userId) {
      return response.unauthorized({
        error: 'Sesi login Satu DSI tidak valid atau sudah kedaluwarsa. Silakan coba lagi.',
      })
    }
    const user = await User.find(userId)
    if (!user || !allowedRoles.includes(user.role)) {
      return response.forbidden({
        error: 'Akun ini tidak punya akses ke aplikasi pembelian lapangan.',
      })
    }
    const token = await User.accessTokens.create(user, ['*'], {
      name: deviceName || 'android',
      expiresIn: '90 days',
    })
    return response.ok({
      token: token.value!.release(),
      expiresAt: token.expiresAt?.toISOString() ?? null,
      user: serializeUser(user),
    })
  }

  async me({ auth, response }: HttpContext) {
    const user = auth.getUserOrFail()
    return response.ok({ user: serializeUser(user) })
  }

  async logout({ auth, response }: HttpContext) {
    await auth.use('api').invalidateToken()
    return response.ok({ ok: true })
  }
}
