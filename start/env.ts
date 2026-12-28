/*
|--------------------------------------------------------------------------
| Environment variables service
|--------------------------------------------------------------------------
|
| The `Env.create` method creates an instance of the Env service. The
| service validates the environment variables and also cast values
| to JavaScript data types.
|
*/

import { Env } from '@adonisjs/core/env'

export default await Env.create(new URL('../', import.meta.url), {
  // Node
  NODE_ENV: Env.schema.enum(['development', 'production', 'test'] as const),
  PORT: Env.schema.number(),
  HOST: Env.schema.string({ format: 'host' }),
  LOG_LEVEL: Env.schema.string(),

  // App
  APP_KEY: Env.schema.secret(),
  APP_URL: Env.schema.string({ format: 'url', tld: false }),

  // Session
  SESSION_DRIVER: Env.schema.enum(['cookie', 'memory', 'database'] as const),

  // Database
  DB_HOST: Env.schema.string({ format: 'host' }),
  DB_PORT: Env.schema.number(),
  DB_USER: Env.schema.string(),
  DB_PASSWORD: Env.schema.string.optional(),
  DB_DATABASE: Env.schema.string(),

  // Uploads
  UPLOAD_PATH: Env.schema.string.optional(),

  // Keycloak / OIDC (optional; disabled by default)
  KEYCLOAK_ENABLED: Env.schema.boolean.optional(),
  KEYCLOAK_ISSUER: Env.schema.string.optional(),
  KEYCLOAK_CLIENT_ID: Env.schema.string.optional(),
  KEYCLOAK_CLIENT_SECRET: Env.schema.secret.optional(),
  KEYCLOAK_MOBILE_CLIENT_ID: Env.schema.string.optional(),
  KEYCLOAK_MOBILE_CLIENT_SECRET: Env.schema.secret.optional(),
  KEYCLOAK_USERNAME_CLAIM: Env.schema.string.optional(),
  KEYCLOAK_SCOPES: Env.schema.string.optional(),
  KEYCLOAK_REDIRECT_URI: Env.schema.string.optional(),
  KEYCLOAK_POST_LOGOUT_REDIRECT_URI: Env.schema.string.optional(),
})
