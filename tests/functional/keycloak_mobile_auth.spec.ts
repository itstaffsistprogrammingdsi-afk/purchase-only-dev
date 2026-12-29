import { test } from '@japa/runner'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import User from '#models/user'
import { resetKeycloakCache } from '#services/keycloak_service'
import { createMobileHandoff, resetMobileHandoffs } from '#services/mobile_sso_service'
import { UserRole } from '#types/enums'

const ISSUER = 'https://keycloak-mobile.example.test/realms/purchase'
const TOKEN_ENDPOINT = `${ISSUER}/protocol/openid-connect/token`
const JWKS_ENDPOINT = `${ISSUER}/protocol/openid-connect/certs`

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url')
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test.group('Keycloak mobile authentication', (group) => {
  const suffix = crypto.randomUUID().slice(0, 8)
  let adminUser: User
  let staffUser: User
  let procurementUser: User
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
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'mobile-test-kid',
    use: 'sig',
    alg: 'RS256',
  }

  let claimUsername = ''
  let claimNonce: string | undefined
  let claimAudience = 'purchase-mobile'
  let invalidCredentials = false
  let failFetch = false
  let lastTokenParams: URLSearchParams | null = null

  function signToken(claims: Record<string, unknown>) {
    const header = { alg: 'RS256', kid: 'mobile-test-kid', typ: 'JWT' }
    const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`
    const signature = sign('RSA-SHA256', Buffer.from(input), privateKey)
    return `${input}.${base64url(signature)}`
  }

  function claimsFor(username: string) {
    const now = Math.floor(Date.now() / 1000)
    return {
      iss: ISSUER,
      aud: claimAudience,
      sub: `sub-${username}`,
      preferred_username: username,
      ...(claimNonce ? { nonce: claimNonce } : {}),
      exp: now + 300,
      iat: now,
    }
  }

  group.setup(async () => {
    for (const key of envKeys) envBackup[key] = process.env[key]
    process.env.KEYCLOAK_ENABLED = 'true'
    process.env.KEYCLOAK_ISSUER = ISSUER
    process.env.KEYCLOAK_CLIENT_ID = 'purchase-web'
    process.env.KEYCLOAK_CLIENT_SECRET = 'web-secret'
    process.env.KEYCLOAK_MOBILE_CLIENT_ID = 'purchase-mobile'
    process.env.KEYCLOAK_MOBILE_CLIENT_SECRET = 'mobile-secret'
    process.env.KEYCLOAK_USERNAME_CLAIM = 'preferred_username'
    process.env.KEYCLOAK_SCOPES = 'openid profile email'
    process.env.KEYCLOAK_REDIRECT_URI = 'http://localhost:3334/auth/keycloak/callback'
    process.env.KEYCLOAK_POST_LOGOUT_REDIRECT_URI = 'http://localhost:3334/login'
    resetKeycloakCache()

    adminUser = await User.create({
      username: `kc-mobile-admin-${suffix}`,
      password: 'local-password-not-used',
      fullName: 'Keycloak Mobile Admin',
      role: UserRole.superadmin,
    })
    procurementUser = await User.create({
      username: `kc-mobile-proc-${suffix}`,
      password: 'local-password-not-used',
      fullName: 'Keycloak Mobile Procurement',
      role: UserRole.procurement,
    })
    staffUser = await User.create({
      username: `kc-mobile-staff-${suffix}`,
      password: 'local-password',
      fullName: 'Keycloak Mobile Staff',
      role: UserRole.main_warehouse_staff,
    })

    originalFetch = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (failFetch) throw new TypeError('network down')
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url === `${ISSUER}/.well-known/openid-configuration`) {
        return jsonResponse({
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/protocol/openid-connect/auth`,
          token_endpoint: TOKEN_ENDPOINT,
          jwks_uri: JWKS_ENDPOINT,
          end_session_endpoint: `${ISSUER}/protocol/openid-connect/logout`,
        })
      }
      if (url === JWKS_ENDPOINT) return jsonResponse({ keys: [rsaJwk] })
      if (url === TOKEN_ENDPOINT && init?.method === 'POST') {
        lastTokenParams = new URLSearchParams(String(init.body ?? ''))
        if (invalidCredentials) return jsonResponse({ error: 'invalid_grant' }, 400)
        return jsonResponse({
          access_token: 'k-access',
          refresh_token: 'k-refresh',
          expires_in: 300,
          id_token: signToken(claimsFor(claimUsername)),
        })
      }
      return jsonResponse({ error: 'unexpected_fetch' }, 500)
    }) as typeof fetch
  })

  group.teardown(async () => {
    globalThis.fetch = originalFetch
    const ids = [adminUser.id, procurementUser.id, staffUser.id]
    await db.from('auth_access_tokens').whereIn('tokenable_id', ids).delete()
    await db.from('users').whereIn('id', ids).delete()
    for (const key of envKeys) {
      if (envBackup[key] === undefined) delete process.env[key]
      else process.env[key] = envBackup[key]
    }
    resetKeycloakCache()
  })

  group.each.teardown(() => {
    claimUsername = ''
    claimNonce = undefined
    claimAudience = 'purchase-mobile'
    invalidCredentials = false
    failFetch = false
    lastTokenParams = null
    resetMobileHandoffs()
  })

  test('valid Keycloak credentials issue a pot_ token and preserve local role', async ({
    client,
    assert,
  }) => {
    claimUsername = procurementUser.username.toUpperCase()
    const response = await client.post('/api/mobile/login').json({
      username: procurementUser.username,
      password: 'anything-valid-for-keycloak',
      deviceName: 'Keycloak device',
    })

    response.assertStatus(200)
    const body = response.body() as {
      token: string
      expiresAt: string
      user: { id: string; username: string; role: string }
    }
    assert.isTrue(body.token.startsWith('pot_'))
    assert.equal(body.user.id, procurementUser.id)
    assert.equal(body.user.role, UserRole.procurement)
    assert.equal(lastTokenParams?.get('grant_type'), 'password')
    assert.equal(lastTokenParams?.get('client_id'), 'purchase-mobile')
    assert.equal(lastTokenParams?.get('client_secret'), 'mobile-secret')
    assert.equal(lastTokenParams?.get('username'), procurementUser.username)

    const me = await client.get('/api/mobile/me').header('Authorization', `Bearer ${body.token}`)
    me.assertStatus(200)
    me.assertBodyContains({ user: { id: procurementUser.id, role: UserRole.procurement } })
  })

  test('invalid Keycloak password returns generic 401', async ({ client, assert }) => {
    claimUsername = adminUser.username
    invalidCredentials = true
    const response = await client.post('/api/mobile/login').json({
      username: adminUser.username,
      password: 'wrong-password',
    })

    response.assertStatus(401)
    assert.deepEqual(response.body(), { error: 'Username atau password salah.' })
  })

  test('unknown local user claim is rejected with 403', async ({ client, assert }) => {
    claimUsername = `ghost-${suffix}`
    const response = await client.post('/api/mobile/login').json({
      username: adminUser.username,
      password: 'anything-valid-for-keycloak',
    })

    response.assertStatus(403)
    assert.include((response.body() as { error: string }).error, 'belum terdaftar')
  })

  test('local role without mobile access is rejected with 403', async ({ client, assert }) => {
    claimUsername = staffUser.username
    const response = await client.post('/api/mobile/login').json({
      username: staffUser.username,
      password: 'anything-valid-for-keycloak',
    })

    response.assertStatus(403)
    assert.deepEqual(response.body(), {
      error: 'Akun ini tidak punya akses ke aplikasi pembelian lapangan.',
    })
  })

  test('incomplete Keycloak config fails closed with 503', async ({ client }) => {
    const previousIssuer = process.env.KEYCLOAK_ISSUER
    process.env.KEYCLOAK_ISSUER = ''
    resetKeycloakCache()
    try {
      const response = await client.post('/api/mobile/login').json({
        username: adminUser.username,
        password: 'local-password-not-used',
      })
      response.assertStatus(503)
    } finally {
      process.env.KEYCLOAK_ISSUER = previousIssuer
      resetKeycloakCache()
    }
  })

  test('unreachable Keycloak fails closed with 503', async ({ client }) => {
    resetKeycloakCache()
    failFetch = true
    const response = await client.post('/api/mobile/login').json({
      username: adminUser.username,
      password: 'anything-valid-for-keycloak',
    })

    response.assertStatus(503)
    failFetch = false
    resetKeycloakCache()
  })

  test('exposes mobile auth config when Satu DSI is enabled', async ({ client, assert }) => {
    const response = await client.get('/api/mobile/auth-config')
    response.assertStatus(200)
    assert.deepEqual(response.body(), { keycloakEnabled: true })
  })

  test('exchanges a one-time PKCE handoff for a pot_ mobile token', async ({ client, assert }) => {
    const verifier = randomBytes(48).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const code = createMobileHandoff(procurementUser.id, challenge)

    const response = await client.post('/api/mobile/keycloak/exchange').json({
      code,
      codeVerifier: verifier,
      deviceName: 'Satu DSI SSO device',
    })
    response.assertStatus(200)
    assert.match(response.body().token, /^pot_/)
    assert.equal(response.body().user.username, procurementUser.username)

    const replay = await client.post('/api/mobile/keycloak/exchange').json({
      code,
      codeVerifier: verifier,
    })
    replay.assertStatus(401)
  })

  test('rejects a PKCE handoff with the wrong verifier', async ({ client }) => {
    const verifier = randomBytes(48).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const code = createMobileHandoff(procurementUser.id, challenge)

    const response = await client.post('/api/mobile/keycloak/exchange').json({
      code,
      codeVerifier: randomBytes(48).toString('base64url'),
    })
    response.assertStatus(401)
  })

  test('completes mobile Satu DSI authorization code flow through localhost return', async ({
    client,
    assert,
  }) => {
    const appState = randomBytes(24).toString('base64url')
    const verifier = randomBytes(48).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')

    const start = await client
      .get(
        `/auth/mobile/keycloak?state=${encodeURIComponent(appState)}&code_challenge=${encodeURIComponent(challenge)}`
      )
      .redirects(0)
    start.assertStatus(302)
    const authUrl = new URL(start.header('location') ?? '')
    assert.equal(authUrl.origin + authUrl.pathname, `${ISSUER}/protocol/openid-connect/auth`)
    const oidcState = authUrl.searchParams.get('state') ?? ''
    const nonce = authUrl.searchParams.get('nonce') ?? ''
    assert.notEqual(oidcState, appState)
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(authUrl.searchParams.get('client_id'), 'purchase-web')

    claimAudience = 'purchase-web'
    claimUsername = procurementUser.username
    claimNonce = nonce
    const callback = await client
      .get(`/auth/keycloak/callback?code=good-code&state=${encodeURIComponent(oidcState)}`)
      .withSession({ keycloak_oauth: start.session('keycloak_oauth') })
      .redirects(0)
    callback.assertStatus(200)
    const match = callback.text().match(/window\.location\.replace\(("(?:[^"\\]|\\.)*")\)/)
    assert.exists(match)
    const back = new URL(JSON.parse(match![1]) as string)
    assert.equal(`${back.origin}${back.pathname}`, 'https://localhost/')
    assert.equal(back.searchParams.get('auth_state'), appState)
    assert.isNull(back.searchParams.get('auth_error'))
    const handoffCode = back.searchParams.get('auth_code') ?? ''
    assert.isAbove(handoffCode.length, 20)
    assert.notInclude(callback.header('location') ?? '', 'localhost')

    const exchange = await client.post('/api/mobile/keycloak/exchange').json({
      code: handoffCode,
      codeVerifier: verifier,
      deviceName: 'Satu DSI WebView',
    })
    exchange.assertStatus(200)
    assert.match(exchange.body().token, /^pot_/)
    assert.equal(exchange.body().user.username, procurementUser.username)
  })

  test('returns mobile auth errors as an HTML return page without localhost redirect', async ({
    client,
    assert,
  }) => {
    const response = await client
      .get('/auth/mobile/keycloak?state=bad&code_challenge=short')
      .redirects(0)
    response.assertStatus(200)
    const match = response.text().match(/window\.location\.replace\(("(?:[^"\\]|\\.)*")\)/)
    assert.exists(match)
    const back = new URL(JSON.parse(match![1]) as string)
    assert.equal(`${back.origin}${back.pathname}`, 'https://localhost/')
    assert.equal(back.searchParams.get('auth_state'), 'bad')
    assert.isNotNull(back.searchParams.get('auth_error'))
    assert.isUndefined(response.header('location'))
  })
})
