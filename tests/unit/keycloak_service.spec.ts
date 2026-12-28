import { test } from '@japa/runner'
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import KeycloakService, { KeycloakError, resetKeycloakCache } from '#services/keycloak_service'
import type { KeycloakConfig } from '#config/keycloak'

function base64url(value: string | Buffer) {
  return Buffer.from(value).toString('base64url')
}

function keyJwk(publicKey: KeyObject, kid: string, alg: string) {
  const jwk = publicKey.export({ format: 'jwk' }) as Record<string, unknown>
  return { ...jwk, kid, use: 'sig', alg }
}

function signJwt(
  payload: Record<string, unknown>,
  privateKey: KeyObject,
  options: {
    alg?: string
    kid?: string
    hash?: string
    ec?: boolean
    header?: Record<string, unknown>
  } = {}
) {
  const alg = options.alg ?? 'RS256'
  const header = { alg, kid: options.kid ?? 'test-kid', typ: 'JWT', ...(options.header ?? {}) }
  const input = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const signature = options.ec
    ? sign(options.hash ?? 'sha256', Buffer.from(input), {
        key: privateKey,
        dsaEncoding: 'ieee-p1363',
      })
    : sign(options.hash ?? 'RSA-SHA256', Buffer.from(input), privateKey)
  return `${input}.${base64url(signature)}`
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

const ISSUER = 'https://keycloak.example.test/realms/purchase'
const AUTH_ENDPOINT = `${ISSUER}/protocol/openid-connect/auth`
const TOKEN_ENDPOINT = `${ISSUER}/protocol/openid-connect/token`
const JWKS_ENDPOINT = `${ISSUER}/protocol/openid-connect/certs`
const LOGOUT_ENDPOINT = `${ISSUER}/protocol/openid-connect/logout`

const baseConfig: KeycloakConfig = {
  enabled: true,
  issuer: ISSUER,
  clientId: 'purchase-web',
  clientSecret: 'web-secret',
  mobileClientId: 'purchase-mobile',
  mobileClientSecret: '',
  usernameClaim: 'preferred_username',
  scopes: 'openid profile email',
  redirectUri: 'https://purchase.example.test/auth/keycloak/callback',
  postLogoutRedirectUri: 'https://purchase.example.test/login',
}

const discovery = {
  issuer: ISSUER,
  authorization_endpoint: AUTH_ENDPOINT,
  token_endpoint: TOKEN_ENDPOINT,
  jwks_uri: JWKS_ENDPOINT,
  end_session_endpoint: LOGOUT_ENDPOINT,
}

test.group('Keycloak OIDC service', (group) => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const rsaJwk = keyJwk(publicKey, 'test-kid', 'RS256')
  const ecJwk = keyJwk(ec.publicKey, 'ec-kid', 'ES256')
  const now = () => Math.floor(Date.now() / 1000)

  group.each.setup(() => resetKeycloakCache())

  function mockFetch(overrides?: {
    tokenHandler?: (params: URLSearchParams) => Response
    keys?: unknown[]
  }) {
    const calls: string[] = []
    const fetchImpl = async (url: string, init?: RequestInit) => {
      calls.push(url)
      if (url === `${ISSUER}/.well-known/openid-configuration`) return jsonResponse(discovery)
      if (url === JWKS_ENDPOINT) return jsonResponse({ keys: overrides?.keys ?? [rsaJwk, ecJwk] })
      if (url === TOKEN_ENDPOINT && init?.method === 'POST') {
        const params = new URLSearchParams(String(init.body ?? ''))
        if (overrides?.tokenHandler) return overrides.tokenHandler(params)
        return jsonResponse({
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          expires_in: 300,
          id_token: signJwt(
            {
              iss: ISSUER,
              aud: 'purchase-mobile',
              sub: 'subject-1',
              preferred_username: 'audit-user',
              nonce: 'nonce-1',
              exp: now() + 300,
              iat: now(),
            },
            privateKey
          ),
        })
      }
      return jsonResponse({ error: 'not_found' }, 404)
    }
    return { fetchImpl: fetchImpl as typeof fetch, calls }
  }

  test('creates authorization URL with state, nonce, and PKCE S256', ({ assert }) => {
    const request = KeycloakService.createAuthorizationRequest(baseConfig, discovery)
    const url = new URL(request.url)
    assert.equal(`${url.origin}${url.pathname}`, AUTH_ENDPOINT)
    assert.equal(url.searchParams.get('client_id'), 'purchase-web')
    assert.equal(url.searchParams.get('redirect_uri'), baseConfig.redirectUri)
    assert.equal(url.searchParams.get('response_type'), 'code')
    assert.equal(url.searchParams.get('scope'), 'openid profile email')
    assert.equal(url.searchParams.get('state'), request.state)
    assert.equal(url.searchParams.get('nonce'), request.nonce)
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(
      url.searchParams.get('code_challenge'),
      createHash('sha256').update(request.codeVerifier).digest('base64url')
    )
    assert.isAbove(request.state.length, 20)
  })

  test('discovers and caches OIDC metadata', async ({ assert }) => {
    const { fetchImpl, calls } = mockFetch()
    const first = await KeycloakService.discover(baseConfig, fetchImpl)
    const second = await KeycloakService.discover(baseConfig, fetchImpl)
    assert.equal(first.token_endpoint, TOKEN_ENDPOINT)
    assert.deepEqual(second, first)
    assert.lengthOf(calls, 1)
  })

  test('verifies valid RS256 and ES256 ID tokens and rejects invalid claims/signatures', async ({
    assert,
  }) => {
    const { fetchImpl } = mockFetch()
    const claims = {
      iss: ISSUER,
      aud: ['purchase-web', 'account'],
      sub: 'subject-1',
      preferred_username: 'audit-user',
      nonce: 'nonce-1',
      exp: now() + 300,
      nbf: now() - 10,
    }
    const rsaToken = signJwt(claims, privateKey)
    const verified = await KeycloakService.verifyIdToken(baseConfig, rsaToken, {
      nonce: 'nonce-1',
      expectedAudience: 'purchase-web',
      fetchImpl,
    })
    assert.equal(verified.preferred_username, 'audit-user')

    const ecToken = signJwt({ ...claims, aud: 'purchase-web' }, ec.privateKey, {
      alg: 'ES256',
      kid: 'ec-kid',
      ec: true,
    })
    const verifiedEc = await KeycloakService.verifyIdToken(baseConfig, ecToken, {
      nonce: 'nonce-1',
      expectedAudience: 'purchase-web',
      fetchImpl,
    })
    assert.equal(verifiedEc.sub, 'subject-1')

    const cases: {
      name: string
      token: string
      options?: { nonce?: string }
      expectedAudience?: string
    }[] = [
      { name: 'wrong nonce', token: rsaToken, options: { nonce: 'other' } },
      { name: 'wrong audience', token: rsaToken, expectedAudience: 'other-client' },
      {
        name: 'wrong issuer',
        token: signJwt({ ...claims, iss: 'https://other/realms/x' }, privateKey),
      },
      {
        name: 'expired',
        token: signJwt({ ...claims, exp: now() - 600 }, privateKey),
      },
      {
        name: 'tampered',
        token: `${rsaToken.slice(0, -2)}xx`,
      },
      {
        name: 'unknown kid',
        token: signJwt(claims, privateKey, { kid: 'missing-kid' }),
      },
      {
        name: 'alg none',
        token: `${base64url(JSON.stringify({ alg: 'none', kid: 'test-kid' }))}.${base64url(
          JSON.stringify(claims)
        )}.`,
      },
      {
        name: 'missing subject',
        token: signJwt({ ...claims, sub: '' }, privateKey),
      },
    ]
    for (const item of cases) {
      try {
        await KeycloakService.verifyIdToken(baseConfig, item.token, {
          ...(item.options ?? { nonce: 'nonce-1' }),
          expectedAudience: item.expectedAudience ?? 'purchase-web',
          fetchImpl,
        })
        assert.fail(`${item.name} should be rejected`)
      } catch (error) {
        assert.instanceOf(error, KeycloakError, item.name)
        assert.equal((error as KeycloakError).code, 'INVALID_TOKEN', item.name)
      }
    }
  })

  test('password grant posts mobile client credentials and maps errors', async ({ assert }) => {
    const { fetchImpl, calls } = mockFetch({
      tokenHandler: (params) => {
        assert.equal(params.get('grant_type'), 'password')
        assert.equal(params.get('client_id'), 'purchase-mobile')
        assert.equal(params.get('username'), 'audit-user')
        assert.equal(params.get('password'), 'secret')
        assert.include(params.get('scope') ?? '', 'openid')
        return jsonResponse({
          access_token: 'access',
          id_token: signJwt(
            {
              iss: ISSUER,
              aud: 'purchase-mobile',
              sub: 's1',
              preferred_username: 'audit-user',
              exp: now() + 300,
            },
            privateKey
          ),
        })
      },
    })
    const tokens = await KeycloakService.passwordGrant(
      baseConfig,
      'audit-user',
      'secret',
      fetchImpl
    )
    assert.isString(tokens.idToken)
    assert.isAbove(calls.length, 0)

    const invalid = mockFetch({
      tokenHandler: () => jsonResponse({ error: 'invalid_grant' }, 400),
    })
    try {
      await KeycloakService.passwordGrant(baseConfig, 'audit-user', 'wrong', invalid.fetchImpl)
      assert.fail('invalid credentials should fail')
    } catch (error) {
      assert.instanceOf(error, KeycloakError)
      assert.equal((error as KeycloakError).code, 'INVALID_CREDENTIALS')
      assert.equal((error as KeycloakError).status, 401)
    }

    for (const payload of [
      { status: 401, error: 'invalid_client' },
      { status: 400, error: 'unauthorized_client' },
    ]) {
      const invalidClient = mockFetch({
        tokenHandler: () => jsonResponse({ error: payload.error }, payload.status),
      })
      try {
        await KeycloakService.passwordGrant(
          baseConfig,
          'audit-user',
          'secret',
          invalidClient.fetchImpl
        )
        assert.fail(`${payload.error} should fail`)
      } catch (error) {
        assert.instanceOf(error, KeycloakError)
        assert.equal((error as KeycloakError).code, 'CONFIG')
      }
    }
  })

  test('exchanges authorization code with PKCE verifier', async ({ assert }) => {
    let captured: URLSearchParams | null = null
    const { fetchImpl } = mockFetch({
      tokenHandler: (params) => {
        captured = params
        return jsonResponse({
          id_token: signJwt(
            {
              iss: ISSUER,
              aud: 'purchase-web',
              sub: 's1',
              preferred_username: 'audit-user',
              nonce: 'nonce-1',
              exp: now() + 300,
            },
            privateKey
          ),
        })
      },
    })
    const tokens = await KeycloakService.exchangeCode(
      baseConfig,
      discovery,
      { code: 'the-code', codeVerifier: 'the-verifier' },
      fetchImpl
    )
    assert.isString(tokens.idToken)
    assert.equal(captured!.get('grant_type'), 'authorization_code')
    assert.equal(captured!.get('client_secret'), 'web-secret')
    assert.equal(captured!.get('code_verifier'), 'the-verifier')
  })

  test('extracts username claim, logout URL, and fails closed on incomplete config', ({
    assert,
  }) => {
    assert.equal(
      KeycloakService.localUsername(baseConfig, { preferred_username: '  Audit.User ' }),
      'Audit.User'
    )
    assert.equal(
      KeycloakService.localUsername(
        { ...baseConfig, usernameClaim: 'nested.email' },
        { nested: { email: 'user@example.test' } }
      ),
      'user@example.test'
    )
    for (const [label, run, code] of [
      ['missing username', () => KeycloakService.localUsername(baseConfig, {}), 'USERNAME_MISSING'],
      [
        'incomplete web config',
        () =>
          KeycloakService.createAuthorizationRequest(
            { ...baseConfig, clientSecret: '' },
            discovery
          ),
        'CONFIG',
      ],
      [
        'incomplete mobile config',
        () => KeycloakService.assertMobileConfig({ ...baseConfig, issuer: '' }),
        'CONFIG',
      ],
    ] as const) {
      try {
        run()
        assert.fail(`${label} should fail`)
      } catch (error) {
        assert.instanceOf(error, KeycloakError)
        assert.equal((error as KeycloakError).code, code)
      }
    }

    const logout = new URL(KeycloakService.logoutUrl(baseConfig, discovery, 'id-token-1'))
    assert.equal(`${logout.origin}${logout.pathname}`, LOGOUT_ENDPOINT)
    assert.equal(logout.searchParams.get('id_token_hint'), 'id-token-1')
    assert.equal(
      logout.searchParams.get('post_logout_redirect_uri'),
      baseConfig.postLogoutRedirectUri
    )
    assert.equal(
      KeycloakService.logoutUrl(baseConfig, { ...discovery, end_session_endpoint: undefined }),
      baseConfig.postLogoutRedirectUri
    )
  })
})
