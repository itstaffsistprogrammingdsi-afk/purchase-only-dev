import { test } from '@japa/runner'
import type { SessionData } from '@adonisjs/session/types'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { resetKeycloakCache } from '#services/keycloak_service'
import { UserRole } from '#types/enums'

const ISSUER = 'https://keycloak.example.test/realms/purchase'
const AUTH_ENDPOINT = `${ISSUER}/protocol/openid-connect/auth`
const TOKEN_ENDPOINT = `${ISSUER}/protocol/openid-connect/token`
const JWKS_ENDPOINT = `${ISSUER}/protocol/openid-connect/certs`
const LOGOUT_ENDPOINT = `${ISSUER}/protocol/openid-connect/logout`
const REDIRECT_URI = 'http://localhost:3334/auth/keycloak/callback'
const POST_LOGOUT_URI = 'http://localhost:3334/login'

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url')
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test.group('Keycloak web authentication', (group) => {
  const suffix = crypto.randomUUID().slice(0, 8)
  let webUser: User
  let localOnlyUser: User
  let originalFetch: typeof fetch
  const envBackup: Record<string, string | undefined> = {}
  const envKeys = [
    'KEYCLOAK_ENABLED',
    'KEYCLOAK_ISSUER',
    'KEYCLOAK_CLIENT_ID',
    'KEYCLOAK_CLIENT_SECRET',
    'KEYCLOAK_MOBILE_CLIENT_ID',
    'KEYCLOAK_MOBILE_CLIENT_SECRET',
    'KEYCLOAK_USERNAME_CLAIM',
    'KEYCLOAK_SCOPES',
    'KEYCLOAK_REDIRECT_URI',
    'KEYCLOAK_POST_LOGOUT_REDIRECT_URI',
  ]
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const rsaJwk = {
    ...(publicKey.export({ format: 'jwk' }) as SessionData),
    kid: 'web-test-kid',
    use: 'sig',
    alg: 'RS256',
  }
  let nextTokenClaims: Record<string, unknown> | null = null
  let lastTokenParams: URLSearchParams | null = null

  function signToken(claims: Record<string, unknown>) {
    const header = { alg: 'RS256', kid: 'web-test-kid', typ: 'JWT' }
    const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`
    const signature = sign('RSA-SHA256', Buffer.from(input), privateKey)
    return `${input}.${base64url(signature)}`
  }

  group.setup(async () => {
    for (const key of envKeys) envBackup[key] = process.env[key]
    process.env.KEYCLOAK_ENABLED = 'true'
    process.env.KEYCLOAK_ISSUER = ISSUER
    process.env.KEYCLOAK_CLIENT_ID = 'purchase-web'
    process.env.KEYCLOAK_CLIENT_SECRET = 'web-secret'
    process.env.KEYCLOAK_MOBILE_CLIENT_ID = 'purchase-mobile'
    process.env.KEYCLOAK_MOBILE_CLIENT_SECRET = ''
    process.env.KEYCLOAK_USERNAME_CLAIM = 'preferred_username'
    process.env.KEYCLOAK_SCOPES = 'openid profile email'
    process.env.KEYCLOAK_REDIRECT_URI = REDIRECT_URI
    process.env.KEYCLOAK_POST_LOGOUT_REDIRECT_URI = POST_LOGOUT_URI
    resetKeycloakCache()

    webUser = await User.create({
      username: `kc-web-${suffix}`,
      password: 'local-password-not-used',
      fullName: 'Keycloak Web User',
      role: UserRole.procurement,
    })
    localOnlyUser = await User.create({
      username: `kc-local-${suffix}`,
      password: 'local-password',
      fullName: 'Local Only',
      role: UserRole.procurement,
    })

    originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === `${ISSUER}/.well-known/openid-configuration`) {
        return jsonResponse({
          issuer: ISSUER,
          authorization_endpoint: AUTH_ENDPOINT,
          token_endpoint: TOKEN_ENDPOINT,
          jwks_uri: JWKS_ENDPOINT,
          end_session_endpoint: LOGOUT_ENDPOINT,
        })
      }
      if (url === JWKS_ENDPOINT) return jsonResponse({ keys: [rsaJwk] })
      if (url === TOKEN_ENDPOINT && init?.method === 'POST') {
        lastTokenParams = new URLSearchParams(String(init.body ?? ''))
        if (!nextTokenClaims) return jsonResponse({ error: 'invalid_grant' }, 400)
        return jsonResponse({
          access_token: 'k-access',
          refresh_token: 'k-refresh',
          expires_in: 300,
          id_token: signToken(nextTokenClaims),
        })
      }
      return jsonResponse({ error: 'unexpected_fetch' }, 500)
    }) as typeof fetch
  })

  group.teardown(async () => {
    globalThis.fetch = originalFetch
    await db
      .from('auth_access_tokens')
      .whereIn('tokenable_id', [webUser.id, localOnlyUser.id])
      .delete()
    await db.from('users').whereIn('id', [webUser.id, localOnlyUser.id]).delete()
    for (const key of envKeys) {
      if (envBackup[key] === undefined) delete process.env[key]
      else process.env[key] = envBackup[key]
    }
    resetKeycloakCache()
  })

  function claimsFor(username: string, nonce: string, overrides: Record<string, unknown> = {}) {
    const now = Math.floor(Date.now() / 1000)
    return {
      iss: ISSUER,
      aud: 'purchase-web',
      sub: `sub-${username}`,
      preferred_username: username,
      nonce,
      exp: now + 300,
      iat: now,
      ...overrides,
    }
  }

  test('login page advertises Keycloak and local password login is disabled', async ({
    client,
    assert,
  }) => {
    const page = await client.get('/login')
    page.assertStatus(200)
    assert.include(page.text(), '"keycloakEnabled":true')

    const submitted = await client
      .post('/login')
      .redirects(0)
      .withCsrfToken()
      .form({ username: localOnlyUser.username, password: 'local-password' })
    submitted.assertStatus(302)
    assert.equal(submitted.header('location'), '/auth/keycloak')

    const dashboard = await client.get('/dashboard').redirects(0)
    dashboard.assertStatus(302)
    assert.equal(dashboard.header('location'), '/login')
  })

  test('authorization code flow logs in local user, keeps local role, and logout clears session', async ({
    client,
    assert,
  }) => {
    const start = await client.get('/auth/keycloak').redirects(0)
    start.assertStatus(302)
    const location = start.header('location') ?? ''
    assert.isTrue(location.startsWith(AUTH_ENDPOINT))
    const authUrl = new URL(location)
    const state = authUrl.searchParams.get('state') ?? ''
    const nonce = authUrl.searchParams.get('nonce') ?? ''
    const challenge = authUrl.searchParams.get('code_challenge') ?? ''
    assert.equal(authUrl.searchParams.get('client_id'), 'purchase-web')
    assert.equal(authUrl.searchParams.get('redirect_uri'), REDIRECT_URI)
    assert.equal(authUrl.searchParams.get('response_type'), 'code')
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256')
    assert.isAbove(state.length, 20)
    assert.isAbove(nonce.length, 20)

    const wrongState = await client
      .get(`/auth/keycloak/callback?code=good-code&state=wrong-state`)
      .withSession(start.session() as SessionData)
      .redirects(0)
    wrongState.assertStatus(302)
    assert.equal(wrongState.header('location'), '/login')

    const restart = await client.get('/auth/keycloak').redirects(0)
    restart.assertStatus(302)
    const secondUrl = new URL(restart.header('location') ?? '')
    const secondState = secondUrl.searchParams.get('state') ?? ''
    const secondNonce = secondUrl.searchParams.get('nonce') ?? ''
    const secondChallenge = secondUrl.searchParams.get('code_challenge') ?? ''
    nextTokenClaims = claimsFor(webUser.username, secondNonce)

    const callback = await client
      .get(`/auth/keycloak/callback?code=good-code&state=${encodeURIComponent(secondState)}`)
      .withSession({
        keycloak_oauth: restart.session('keycloak_oauth'),
      })
      .redirects(0)
    callback.assertStatus(302)
    assert.equal(callback.header('location'), '/dashboard')

    assert.equal(lastTokenParams?.get('grant_type'), 'authorization_code')
    assert.equal(lastTokenParams?.get('code'), 'good-code')
    assert.equal(lastTokenParams?.get('client_secret'), 'web-secret')
    assert.equal(
      createHash('sha256')
        .update(lastTokenParams?.get('code_verifier') ?? '')
        .digest('base64url'),
      secondChallenge
    )
    assert.notEqual(challenge, secondChallenge)

    const loggedInSession = callback.session() as SessionData
    const dashboard = await client.get('/dashboard').withSession(loggedInSession)
    dashboard.assertStatus(200)

    const me = await client
      .get('/api/purchase-requests/items/fulfillable')
      .redirects(0)
      .loginAs(webUser)
    me.assertStatus(200)

    const logout = await client
      .get('/auth/keycloak/logout')
      .withSession(loggedInSession)
      .redirects(0)
    logout.assertStatus(302)
    const logoutLocation = logout.header('location') ?? ''
    assert.isTrue(logoutLocation.startsWith(LOGOUT_ENDPOINT))
    const logoutUrl = new URL(logoutLocation)
    assert.equal(logoutUrl.searchParams.get('post_logout_redirect_uri'), POST_LOGOUT_URI)
    assert.isNotEmpty(logoutUrl.searchParams.get('id_token_hint') ?? '')

    const afterLogout = await client.get('/dashboard').redirects(0)
    afterLogout.assertStatus(302)
    assert.equal(afterLogout.header('location'), '/login')
  })

  test('callback rejects unknown local user and invalid ID token claims', async ({
    client,
    assert,
  }) => {
    const start = await client.get('/auth/keycloak').redirects(0)
    const authUrl = new URL(start.header('location') ?? '')
    const state = authUrl.searchParams.get('state') ?? ''
    const nonce = authUrl.searchParams.get('nonce') ?? ''
    nextTokenClaims = claimsFor(`ghost-${suffix}`, nonce)
    const unknown = await client
      .get(`/auth/keycloak/callback?code=code-ghost&state=${encodeURIComponent(state)}`)
      .withSession({ keycloak_oauth: start.session('keycloak_oauth') })
      .redirects(0)
    unknown.assertStatus(302)
    assert.equal(unknown.header('location'), '/login')
    const dashboard = await client.get('/dashboard').redirects(0)
    dashboard.assertStatus(302)
    assert.equal(dashboard.header('location'), '/login')

    const restart = await client.get('/auth/keycloak').redirects(0)
    const secondUrl = new URL(restart.header('location') ?? '')
    nextTokenClaims = claimsFor(webUser.username, 'wrong-nonce')
    const invalidNonce = await client
      .get(
        `/auth/keycloak/callback?code=code-bad&state=${encodeURIComponent(
          secondUrl.searchParams.get('state') ?? ''
        )}`
      )
      .withSession({ keycloak_oauth: restart.session('keycloak_oauth') })
      .redirects(0)
    invalidNonce.assertStatus(302)
    assert.equal(invalidNonce.header('location'), '/login')
    const stillLoggedOut = await client.get('/dashboard').redirects(0)
    stillLoggedOut.assertStatus(302)
    assert.equal(stillLoggedOut.header('location'), '/login')
  })
})
