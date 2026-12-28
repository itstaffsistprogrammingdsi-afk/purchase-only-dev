import env from '#start/env'
import { appUrl } from '#config/app'

export type KeycloakConfig = {
  enabled: boolean
  issuer: string
  clientId: string
  clientSecret: string
  mobileClientId: string
  mobileClientSecret: string
  usernameClaim: string
  scopes: string
  redirectUri: string
  postLogoutRedirectUri: string
}

function text(value: unknown) {
  if (value === undefined || value === null) return ''
  return String(value).trim()
}

function secretText(value: unknown) {
  if (
    value &&
    typeof value === 'object' &&
    'release' in value &&
    typeof (value as { release?: unknown }).release === 'function'
  ) {
    return text((value as { release: () => unknown }).release())
  }
  return text(value)
}

function booleanValue(value: unknown) {
  if (typeof value === 'boolean') return value
  const normalized = text(value).toLowerCase()
  return ['1', 'true', 'yes', 'on'].includes(normalized)
}

export function buildKeycloakConfig(): KeycloakConfig {
  const clientId = text(env.get('KEYCLOAK_CLIENT_ID'))
  const clientSecret = secretText(env.get('KEYCLOAK_CLIENT_SECRET'))
  const mobileClientId = text(env.get('KEYCLOAK_MOBILE_CLIENT_ID')) || clientId
  const mobileClientSecret =
    secretText(env.get('KEYCLOAK_MOBILE_CLIENT_SECRET')) ||
    (mobileClientId === clientId ? clientSecret : '')
  const baseUrl = text(appUrl).replace(/\/+$/, '')
  const issuer = text(env.get('KEYCLOAK_ISSUER')).replace(/\/+$/, '')
  const scopes = text(env.get('KEYCLOAK_SCOPES')) || 'openid profile email'

  return {
    enabled: booleanValue(env.get('KEYCLOAK_ENABLED')),
    issuer,
    clientId,
    clientSecret,
    mobileClientId,
    mobileClientSecret,
    usernameClaim: text(env.get('KEYCLOAK_USERNAME_CLAIM')) || 'preferred_username',
    scopes: scopes.includes('openid') ? scopes : `openid ${scopes}`,
    redirectUri: text(env.get('KEYCLOAK_REDIRECT_URI')) || `${baseUrl}/auth/keycloak/callback`,
    postLogoutRedirectUri: text(env.get('KEYCLOAK_POST_LOGOUT_REDIRECT_URI')) || `${baseUrl}/login`,
  }
}

export default buildKeycloakConfig
