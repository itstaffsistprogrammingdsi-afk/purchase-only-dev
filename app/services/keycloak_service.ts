import { createHash, createPublicKey, randomBytes, verify, type KeyObject } from 'node:crypto'
import User from '#models/user'
import { UserRole } from '#types/enums'
import { buildKeycloakConfig, type KeycloakConfig } from '#config/keycloak'

export type KeycloakDiscovery = {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  end_session_endpoint?: string
}

export type KeycloakTokens = {
  idToken: string
  accessToken: string | null
  refreshToken: string | null
  expiresIn: number | null
}

export type KeycloakAuthorizationRequest = {
  url: string
  state: string
  nonce: string
  codeVerifier: string
}

export type KeycloakErrorCode =
  | 'CONFIG'
  | 'UNAVAILABLE'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_TOKEN'
  | 'USERNAME_MISSING'
  | 'ROLE_UNKNOWN'
  | 'TOKEN_EXCHANGE_FAILED'

export class KeycloakError extends Error {
  constructor(
    public code: KeycloakErrorCode,
    public status: number,
    message: string
  ) {
    super(message)
    this.name = 'KeycloakError'
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

type Jwk = {
  kty?: string
  kid?: string
  use?: string
  alg?: string
  [key: string]: unknown
}

type CacheEntry<T> = {
  expiresAt: number
  value: T
}

const CACHE_TTL_MS = 5 * 60 * 1000
const CLOCK_SKEW_SECONDS = 60
const discoveryCache = new Map<string, CacheEntry<KeycloakDiscovery>>()
const jwksCache = new Map<string, CacheEntry<Jwk[]>>()

const ALGORITHMS: Record<string, { hash: 'sha256' | 'sha384' | 'sha512'; kty: 'RSA' | 'EC' }> = {
  RS256: { hash: 'sha256', kty: 'RSA' },
  RS384: { hash: 'sha384', kty: 'RSA' },
  RS512: { hash: 'sha512', kty: 'RSA' },
  ES256: { hash: 'sha256', kty: 'EC' },
  ES384: { hash: 'sha384', kty: 'EC' },
  ES512: { hash: 'sha512', kty: 'EC' },
}

const DEFAULT_UNAVAILABLE = 'Layanan login Keycloak tidak dapat dihubungi.'
const CONFIG_MESSAGE = 'Konfigurasi Keycloak belum lengkap. Periksa environment KEYCLOAK_*.'
const INVALID_TOKEN_MESSAGE = 'Token identitas Keycloak tidak valid.'

function normalizeIssuer(value: string) {
  return value.trim().replace(/\/+$/, '')
}

function decodeJwtPart(part: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not object')
    }
    return parsed as Record<string, unknown>
  } catch {
    throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
  }
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

async function request(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit | undefined,
  unavailableMessage = DEFAULT_UNAVAILABLE
) {
  try {
    return await fetchImpl(url, init)
  } catch {
    throw new KeycloakError('UNAVAILABLE', 503, unavailableMessage)
  }
}

async function readJson(response: Response) {
  try {
    return (await response.json()) as Record<string, unknown>
  } catch {
    throw new KeycloakError('UNAVAILABLE', 503, DEFAULT_UNAVAILABLE)
  }
}

export function resetKeycloakCache() {
  discoveryCache.clear()
  jwksCache.clear()
}

export default class KeycloakService {
  static isEnabled() {
    return buildKeycloakConfig().enabled
  }

  static config(): KeycloakConfig {
    return buildKeycloakConfig()
  }

  static assertWebConfig(config: KeycloakConfig) {
    if (
      !config.issuer ||
      !config.clientId ||
      !config.clientSecret ||
      !config.redirectUri ||
      !config.postLogoutRedirectUri
    ) {
      throw new KeycloakError('CONFIG', 503, CONFIG_MESSAGE)
    }
  }

  static assertMobileConfig(config: KeycloakConfig) {
    if (!config.issuer || !config.mobileClientId) {
      throw new KeycloakError('CONFIG', 503, CONFIG_MESSAGE)
    }
  }

  static async discover(
    config: KeycloakConfig = this.config(),
    fetchImpl: FetchLike = globalThis.fetch
  ): Promise<KeycloakDiscovery> {
    if (!config.issuer) throw new KeycloakError('CONFIG', 503, CONFIG_MESSAGE)
    const issuer = normalizeIssuer(config.issuer)
    const cached = discoveryCache.get(issuer)
    if (cached && cached.expiresAt > Date.now()) return cached.value

    const response = await request(fetchImpl, `${issuer}/.well-known/openid-configuration`, {
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw new KeycloakError('UNAVAILABLE', 503, DEFAULT_UNAVAILABLE)
    const body = await readJson(response)
    const discovery: KeycloakDiscovery = {
      issuer: text(body.issuer),
      authorization_endpoint: text(body.authorization_endpoint),
      token_endpoint: text(body.token_endpoint),
      jwks_uri: text(body.jwks_uri),
      end_session_endpoint: text(body.end_session_endpoint) || undefined,
    }
    if (
      !discovery.authorization_endpoint ||
      !discovery.token_endpoint ||
      !discovery.jwks_uri ||
      normalizeIssuer(discovery.issuer) !== issuer
    ) {
      throw new KeycloakError('CONFIG', 503, 'Dokumentasi OIDC Keycloak tidak valid.')
    }
    discoveryCache.set(issuer, { expiresAt: Date.now() + CACHE_TTL_MS, value: discovery })
    return discovery
  }

  static createAuthorizationRequest(
    config: KeycloakConfig,
    discovery: KeycloakDiscovery
  ): KeycloakAuthorizationRequest {
    this.assertWebConfig(config)
    const state = randomBytes(32).toString('base64url')
    const nonce = randomBytes(32).toString('base64url')
    const codeVerifier = randomBytes(48).toString('base64url')
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
    const url = new URL(discovery.authorization_endpoint)
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('redirect_uri', config.redirectUri)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', config.scopes)
    url.searchParams.set('state', state)
    url.searchParams.set('nonce', nonce)
    url.searchParams.set('code_challenge', codeChallenge)
    url.searchParams.set('code_challenge_method', 'S256')
    return { url: url.toString(), state, nonce, codeVerifier }
  }

  static async exchangeCode(
    config: KeycloakConfig,
    discovery: KeycloakDiscovery,
    input: { code: string; codeVerifier: string },
    fetchImpl: FetchLike = globalThis.fetch
  ): Promise<KeycloakTokens> {
    this.assertWebConfig(config)
    const params = new URLSearchParams()
    params.set('grant_type', 'authorization_code')
    params.set('client_id', config.clientId)
    params.set('client_secret', config.clientSecret)
    params.set('code', input.code)
    params.set('redirect_uri', config.redirectUri)
    params.set('code_verifier', input.codeVerifier)
    try {
      return await this.postToken(discovery.token_endpoint, params, fetchImpl, {
        invalidMessage: 'Login Satu DSI gagal. Silakan coba lagi.',
        invalidCode: 'TOKEN_EXCHANGE_FAILED',
      })
    } catch (error) {
      if (error instanceof KeycloakError && error.code === 'INVALID_CREDENTIALS') {
        throw new KeycloakError('TOKEN_EXCHANGE_FAILED', 401, error.message)
      }
      throw error
    }
  }

  static async passwordGrant(
    config: KeycloakConfig,
    username: string,
    password: string,
    fetchImpl: FetchLike = globalThis.fetch
  ): Promise<KeycloakTokens> {
    this.assertMobileConfig(config)
    const params = new URLSearchParams()
    params.set('grant_type', 'password')
    params.set('client_id', config.mobileClientId)
    if (config.mobileClientSecret) params.set('client_secret', config.mobileClientSecret)
    params.set('username', username)
    params.set('password', password)
    params.set('scope', config.scopes)
    return this.postToken(discoveryFor(config, fetchImpl), params, fetchImpl, {
      invalidMessage: 'Username atau password salah.',
      invalidCode: 'INVALID_CREDENTIALS',
    })
  }

  private static async postToken(
    endpointPromise: string | Promise<string>,
    params: URLSearchParams,
    fetchImpl: FetchLike,
    messages: { invalidMessage: string; invalidCode: KeycloakErrorCode }
  ): Promise<KeycloakTokens> {
    const endpoint = await endpointPromise
    const response = await request(fetchImpl, endpoint, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    })
    const body = await readJson(response).catch((error) => {
      if (response.status === 400 || response.status === 401) return {} as Record<string, unknown>
      throw error
    })
    if (!response.ok) {
      const errorCode = text(body.error)
      if (errorCode === 'invalid_client' || errorCode === 'unauthorized_client') {
        throw new KeycloakError('CONFIG', 503, CONFIG_MESSAGE)
      }
      if (response.status === 400 || response.status === 401) {
        throw new KeycloakError(messages.invalidCode, 401, messages.invalidMessage)
      }
      throw new KeycloakError('UNAVAILABLE', 503, DEFAULT_UNAVAILABLE)
    }
    const idToken = text(body.id_token)
    if (!idToken) {
      throw new KeycloakError('TOKEN_EXCHANGE_FAILED', 401, messages.invalidMessage)
    }
    const expiresIn = Number(body.expires_in)
    return {
      idToken,
      accessToken: text(body.access_token) || null,
      refreshToken: text(body.refresh_token) || null,
      expiresIn: Number.isFinite(expiresIn) ? expiresIn : null,
    }
  }

  static async verifyIdToken(
    config: KeycloakConfig,
    idToken: string,
    options: {
      nonce?: string
      expectedAudience?: string
      fetchImpl?: FetchLike
    } = {}
  ): Promise<Record<string, unknown>> {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch
    const parts = idToken.split('.')
    if (parts.length !== 3) throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    const header = decodeJwtPart(parts[0])
    const claims = decodeJwtPart(parts[1])
    const alg = text(header.alg)
    const algorithm = ALGORITHMS[alg]
    if (!algorithm) throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    const kid = text(header.kid)
    if (!config.issuer || !text(claims.iss)) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    const discovery = await this.discover(config, fetchImpl)
    const key = await this.resolveSigningKey(discovery, kid, fetchImpl)
    if (key.kty !== algorithm.kty) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    if (key.alg && key.alg !== alg) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    const keyObject = this.importPublicKey(key)
    const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`)
    const signature = Buffer.from(parts[2], 'base64url')
    let valid = false
    try {
      valid =
        algorithm.kty === 'EC'
          ? verify(
              algorithm.hash,
              signingInput,
              { key: keyObject, dsaEncoding: 'ieee-p1363' },
              signature
            )
          : verify(algorithm.hash, signingInput, keyObject, signature)
    } catch {
      valid = false
    }
    if (!valid) throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)

    const now = Math.floor(Date.now() / 1000)
    if (normalizeIssuer(text(claims.iss)) !== normalizeIssuer(config.issuer)) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    const expectedAudience = options.expectedAudience ?? config.clientId
    const rawAud = claims.aud
    const audiences = Array.isArray(rawAud)
      ? rawAud.map((item) => String(item))
      : typeof rawAud === 'string'
        ? [rawAud]
        : []
    if (!expectedAudience || !audiences.includes(expectedAudience)) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    if (typeof claims.exp !== 'number' || claims.exp <= now - CLOCK_SKEW_SECONDS) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    if (
      claims.nbf !== undefined &&
      (typeof claims.nbf !== 'number' || claims.nbf > now + CLOCK_SKEW_SECONDS)
    ) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    if (options.nonce !== undefined && claims.nonce !== options.nonce) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    if (text(claims.sub).length === 0) {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    return claims
  }

  private static async resolveSigningKey(
    discovery: KeycloakDiscovery,
    kid: string,
    fetchImpl: FetchLike
  ): Promise<Jwk> {
    const attempt = async (refresh: boolean) => {
      const keys = await this.loadJwks(discovery.jwks_uri, fetchImpl, refresh)
      if (kid) return keys.find((key) => text(key.kid) === kid)
      return keys.length === 1 ? keys[0] : undefined
    }
    const found = (await attempt(false)) ?? (await attempt(true))
    if (!found) throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    if (found.use && found.use !== 'sig') {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
    return found
  }

  private static async loadJwks(jwksUri: string, fetchImpl: FetchLike, refresh: boolean) {
    const cached = jwksCache.get(jwksUri)
    if (!refresh && cached && cached.expiresAt > Date.now()) return cached.value
    const response = await request(fetchImpl, jwksUri, {
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) throw new KeycloakError('UNAVAILABLE', 503, DEFAULT_UNAVAILABLE)
    const body = await readJson(response)
    const keys = Array.isArray(body.keys) ? (body.keys as Jwk[]) : []
    if (keys.length === 0) throw new KeycloakError('CONFIG', 503, 'JWKS Keycloak kosong.')
    jwksCache.set(jwksUri, { expiresAt: Date.now() + CACHE_TTL_MS, value: keys })
    return keys
  }

  private static importPublicKey(jwk: Jwk): KeyObject {
    try {
      return createPublicKey({
        key: jwk as unknown as Parameters<typeof createPublicKey>[0] extends { key?: infer K }
          ? K
          : never,
        format: 'jwk',
      })
    } catch {
      throw new KeycloakError('INVALID_TOKEN', 401, INVALID_TOKEN_MESSAGE)
    }
  }

  static localUsername(config: KeycloakConfig, claims: Record<string, unknown>) {
    const value = config.usernameClaim
      .split('.')
      .filter(Boolean)
      .reduce<unknown>((current, key) => {
        if (!current || typeof current !== 'object' || Array.isArray(current)) return undefined
        return (current as Record<string, unknown>)[key]
      }, claims)
    const candidate = Array.isArray(value) ? value.find((item) => text(item)) : value
    const username = text(candidate)
    if (!username) {
      throw new KeycloakError(
        'USERNAME_MISSING',
        403,
        'Akun Satu DSI tidak memiliki identitas pengguna yang dikenali.'
      )
    }
    return username
  }

  static async findLocalUser(config: KeycloakConfig, claims: Record<string, unknown>) {
    const username = this.localUsername(config, claims)
    const user = await User.query()
      .whereRaw('lower(username) = ?', [username.toLowerCase()])
      .first()
    if (!user) {
      throw new KeycloakError(
        'USERNAME_MISSING',
        403,
        'Akun Satu DSI belum terdaftar di aplikasi. Hubungi superadmin.'
      )
    }
    if (!Object.values(UserRole).includes(user.role as UserRole)) {
      throw new KeycloakError(
        'ROLE_UNKNOWN',
        403,
        'Role akun lokal tidak dikenal. Hubungi superadmin.'
      )
    }
    return user
  }

  static logoutUrl(config: KeycloakConfig, discovery: KeycloakDiscovery, idToken?: string) {
    if (!discovery.end_session_endpoint) return config.postLogoutRedirectUri
    const url = new URL(discovery.end_session_endpoint)
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('post_logout_redirect_uri', config.postLogoutRedirectUri)
    if (idToken) url.searchParams.set('id_token_hint', idToken)
    return url.toString()
  }
}

async function discoveryFor(config: KeycloakConfig, fetchImpl: FetchLike) {
  const discovery = await KeycloakService.discover(config, fetchImpl)
  return discovery.token_endpoint
}
