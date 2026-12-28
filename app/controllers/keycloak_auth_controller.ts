import { timingSafeEqual } from 'node:crypto'
import type { HttpContext } from '@adonisjs/core/http'
import KeycloakService, { KeycloakError } from '#services/keycloak_service'

type OAuthState = {
  state: string
  nonce: string
  codeVerifier: string
}

function sameValue(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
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

  async callback({ request, response, session, auth, logger }: HttpContext) {
    if (!KeycloakService.isEnabled()) {
      return response.redirect().withQs(false).toRoute('session.create')
    }
    const saved = session.pull('keycloak_oauth') as OAuthState | undefined
    const oauthError = String(request.input('error') ?? '').trim()
    const code = String(request.input('code') ?? '').trim()
    const state = String(request.input('state') ?? '').trim()

    if (oauthError) {
      session.flash('error', 'Login Satu DSI dibatalkan atau ditolak.')
      return response.redirect().withQs(false).toRoute('session.create')
    }
    if (!saved || !code || !state || !saved.state || !sameValue(state, saved.state)) {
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
