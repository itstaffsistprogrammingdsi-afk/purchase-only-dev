import { timingSafeEqual } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import KeycloakService, { KeycloakError } from '#services/keycloak_service'
import {
  createMobileHandoff,
  isSafeOpaqueToken,
  isValidPkceChallenge,
} from '#services/mobile_sso_service'
import { UserRole } from '#types/enums'

type MobileOAuthState = {
  state: string
  codeChallenge: string
}

type OAuthState = {
  state: string
  nonce: string
  codeVerifier: string
  mobile?: MobileOAuthState
}

const MOBILE_RETURN_URL = 'https://localhost/'
const MOBILE_ALLOWED_ROLES: string[] = [UserRole.superadmin, UserRole.procurement]

function sameValue(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function escapeScriptJson(value: string) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029')
}

/**
 * Android WebView mengikuti redirect 302 dari server ke https://localhost
 * di luar shouldInterceptRequest Capacitor, sehingga mencoba koneksi TCP
 * nyata dan gagal ERR_CONNECTION_REFUSED. Kembalikan halaman HTML yang
 * melakukan navigasi baru ke origin lokal aplikasi agar aset tertangkap
 * oleh WebViewLocalServer (berlaku juga untuk APK lama).
 */
function mobileRedirect(response: HttpContext['response'], params: Record<string, string>) {
  const url = new URL(MOBILE_RETURN_URL)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  const target = url.toString()
  const href = escapeHtml(target)
  const scriptTarget = escapeScriptJson(target)
  response.header('Cache-Control', 'no-store')
  response.header('Referrer-Policy', 'no-referrer')
  response.header(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
  )
  response.status(200).header('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Kembali ke DSI Purchase</title>
  </head>
  <body>
    <p>Mengembalikan ke aplikasi…</p>
    <p><a href="${href}" id="lanjutkan">Lanjutkan ke DSI Purchase</a></p>
    <script>window.location.replace(${scriptTarget})</script>
  </body>
</html>`)
}

export default class KeycloakAuthController {
  async login({ response, session, logger }: HttpContext) {
    if (!KeycloakService.isEnabled()) {
      session.flash('error', 'Login Satu DSI tidak diaktifkan.')
      return response.redirect().withQs(false).toRoute('session.create')
    }
    try {
      const config = KeycloakService.config()
      KeycloakService.assertWebConfig(config)
      const discovery = await KeycloakService.discover(config)
      const request = KeycloakService.createAuthorizationRequest(config, discovery)
      const state: OAuthState = {
        state: request.state,
        nonce: request.nonce,
        codeVerifier: request.codeVerifier,
      }
      session.put('keycloak_oauth', state)
      return response.redirect(request.url)
    } catch (error) {
      logger.error({ err: error, scope: 'keycloak.login' }, 'Keycloak login start failed')
      session.flash(
        'error',
        'Tidak dapat memulai login Satu DSI. Periksa konfigurasi atau hubungi admin.'
      )
      return response.redirect().withQs(false).toRoute('session.create')
    }
  }

  async mobileStart({ request, response, session, logger }: HttpContext) {
    const appState = String(request.input('state') ?? '').trim()
    const codeChallenge = String(request.input('code_challenge') ?? '').trim()
    if (!isSafeOpaqueToken(appState) || !isValidPkceChallenge(codeChallenge)) {
      return mobileRedirect(response, {
        auth_error: 'Permintaan login Satu DSI tidak valid.',
        ...(appState ? { auth_state: appState } : {}),
      })
    }
    if (!KeycloakService.isEnabled()) {
      return mobileRedirect(response, {
        auth_error: 'Login Satu DSI tidak diaktifkan.',
        auth_state: appState,
      })
    }
    try {
      const config = KeycloakService.config()
      KeycloakService.assertWebConfig(config)
      const discovery = await KeycloakService.discover(config)
      const authRequest = KeycloakService.createAuthorizationRequest(config, discovery)
      const state: OAuthState = {
        state: authRequest.state,
        nonce: authRequest.nonce,
        codeVerifier: authRequest.codeVerifier,
        mobile: { state: appState, codeChallenge },
      }
      session.put('keycloak_oauth', state)
      return response.redirect(authRequest.url, false)
    } catch (error) {
      logger.error(
        { err: error, scope: 'keycloak.mobileStart' },
        'Keycloak mobile login start failed'
      )
      return mobileRedirect(response, {
        auth_error: 'Tidak dapat memulai login Satu DSI. Periksa konfigurasi atau hubungi admin.',
        auth_state: appState,
      })
    }
  }

  async callback({ request, response, session, auth, logger }: HttpContext) {
    if (!KeycloakService.isEnabled()) {
      return response.redirect().withQs(false).toRoute('session.create')
    }
    const saved = session.pull('keycloak_oauth') as OAuthState | undefined
    const mobile = saved?.mobile
    const oauthError = String(request.input('error') ?? '').trim()
    const code = String(request.input('code') ?? '').trim()
    const state = String(request.input('state') ?? '').trim()

    const failMobile = (message: string) => {
      session.clear()
      return mobileRedirect(response, {
        auth_error: message,
        ...(mobile ? { auth_state: mobile.state } : {}),
      })
    }

    if (oauthError) {
      if (mobile) return failMobile('Login Satu DSI dibatalkan atau ditolak.')
      session.flash('error', 'Login Satu DSI dibatalkan atau ditolak.')
      return response.redirect().withQs(false).toRoute('session.create')
    }
    if (!saved || !code || !state || !saved.state || !sameValue(state, saved.state)) {
      if (mobile) return failMobile('Sesi login Satu DSI tidak valid. Silakan coba lagi.')
      session.flash('error', 'Sesi login Satu DSI tidak valid. Silakan coba lagi.')
      return response.redirect().withQs(false).toRoute('session.create')
    }

    let attemptedUsername = ''
    try {
      const config = KeycloakService.config()
      KeycloakService.assertWebConfig(config)
      const discovery = await KeycloakService.discover(config)
      const tokens = await KeycloakService.exchangeCode(config, discovery, {
        code,
        codeVerifier: saved.codeVerifier,
      })
      const claims = await KeycloakService.verifyIdToken(config, tokens.idToken, {
        nonce: saved.nonce,
        expectedAudience: config.clientId,
      })
      attemptedUsername = KeycloakService.localUsername(config, claims)
      const user = await KeycloakService.findLocalUser(config, claims)
      if (mobile) {
        if (!MOBILE_ALLOWED_ROLES.includes(user.role)) {
          throw new KeycloakError(
            'ROLE_UNKNOWN',
            403,
            'Akun ini tidak punya akses ke aplikasi pembelian lapangan.'
          )
        }
        const handoffCode = createMobileHandoff(user.id, mobile.codeChallenge)
        session.clear()
        return mobileRedirect(response, { auth_code: handoffCode, auth_state: mobile.state })
      }
      await auth.use('web').login(user)
      session.put('keycloak_id_token', tokens.idToken)
      return response.redirect().withQs(false).toRoute('dashboard')
    } catch (error) {
      logger.error(
        { err: error, scope: 'keycloak.callback', username: attemptedUsername || undefined },
        'Keycloak login failed'
      )
      const message =
        error instanceof KeycloakError &&
        (error.code === 'USERNAME_MISSING' || error.code === 'ROLE_UNKNOWN')
          ? error.message
          : 'Login Satu DSI gagal. Silakan coba lagi atau hubungi admin.'
      if (mobile) return failMobile(message)
      session.flash('error', message)
      return response.redirect().withQs(false).toRoute('session.create')
    }
  }

  async logout({ response, session, auth, logger }: HttpContext) {
    const config = KeycloakService.config()
    const idTokenValue = session.get('keycloak_id_token')
    const idToken = typeof idTokenValue === 'string' ? idTokenValue : undefined
    try {
      await auth.use('web').logout()
    } catch {
      // Local session may already be gone; logout should still continue.
    }
    session.clear()
    if (!config.enabled) return response.redirect().withQs(false).toRoute('session.create')
    try {
      KeycloakService.assertWebConfig(config)
      const discovery = await KeycloakService.discover(config)
      return response.redirect(KeycloakService.logoutUrl(config, discovery, idToken))
    } catch (error) {
      logger.warn({ err: error, scope: 'keycloak.logout' }, 'Keycloak logout redirect failed')
      return response.redirect().withQs(false).toRoute('session.create')
    }
  }
}
