# Keycloak OIDC Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add optional Keycloak OIDC authentication for the web app and mobile API while keeping local roles/authorization in the existing `users` table.

**Architecture:** `config/keycloak.ts` reads optional `KEYCLOAK_*` env values. `KeycloakService` performs OIDC discovery, authorization URL/PKCE, code exchange, password grant for APK, JWKS ID-token verification, claim mapping and logout URL using built-in `fetch`/`node:crypto`. `KeycloakAuthController` handles web login/callback/logout; `SessionController` and `MobileAuthController` branch on `KeycloakService.isEnabled()`. Login page and app layout conditionally render Keycloak login/logout; local behavior remains untouched when disabled.

**Tech Stack:** AdonisJS 7, Vine, Lucid/PostgreSQL, React/Inertia, Node 24 crypto/fetch, Japa/Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-keycloak-integration.md`

## Global Constraints

- No database schema/migration changes; no new npm dependencies; no changes to roles/policies or `purchase-field-v1`.
- Default `KEYCLOAK_ENABLED=false` must preserve all existing behavior/tests.
- Fail closed when enabled with incomplete config; never fall back to local password verification.
- Never log passwords, client secrets or tokens.
- APK UI unchanged; existing `POST /api/mobile/login` response contract (`token`, `expiresAt`, `user`) preserved.

## Review Focus

- Expired/tampered/missing-kid ID tokens and wrong issuer/audience/nonce must be rejected.
- Keycloak username claim mismatch (case-insensitive) must not create a user or change roles.
- PKCE/state/nonce must be single-use and session-bound; callback replay/wrong state rejected.
- Mobile login rate limit/error codes (401 invalid creds, 403 unknown local role/user, 503 unreachable/misconfigured) must stay safe and generic.
- Logout must clear local session even if Keycloak discovery/logout fails.

---

### Task 1: Config + KeycloakService

**Files:**

- Create: `config/keycloak.ts`
- Create: `app/services/keycloak_service.ts`
- Modify: `start/env.ts`, `.env.example`
- Test: `tests/unit/keycloak_service.spec.ts`

**Interfaces:**

- `KeycloakService.isEnabled(): boolean`
- `KeycloakService.config(): KeycloakConfig`
- `KeycloakConfig` fields: `enabled, issuer, clientId, clientSecret, mobileClientId, mobileClientSecret, usernameClaim, scopes, redirectUri, postLogoutRedirectUri`.
- `KeycloakService.discover(config, fetchImpl = fetch): Promise<KeycloakDiscovery>` (cached per issuer + `resetCache()` for tests)
- `KeycloakService.createAuthorizationUrl(config, discovery): Promise<{ url, state, nonce, codeVerifier }>`
- `KeycloakService.exchangeCode(config, discovery, { code, codeVerifier, fetchImpl }): Promise<KeycloakTokens>`
- `KeycloakService.passwordGrant(config, username, password, fetchImpl): Promise<KeycloakTokens>`
- `KeycloakService.verifyIdToken(config, idToken, { nonce?, expectedAudience?, fetchImpl? }): Promise<Record<string, unknown>>`
- `KeycloakService.localUsername(config, claims): string` (throws `KeycloakError` with code)
- `KeycloakService.logoutUrl(config, discovery, idToken?): string`
- `KeycloakError` with `code` and `status` (401 invalid creds, 503 unavailable/config).

**Env placeholders:** `KEYCLOAK_ENABLED`, `KEYCLOAK_ISSUER`, `KEYCLOAK_CLIENT_ID`, `KEYCLOAK_CLIENT_SECRET`, `KEYCLOAK_MOBILE_CLIENT_ID`, `KEYCLOAK_MOBILE_CLIENT_SECRET`, `KEYCLOAK_USERNAME_CLAIM`, `KEYCLOAK_SCOPES`, `KEYCLOAK_REDIRECT_URI`, `KEYCLOAK_POST_LOGOUT_REDIRECT_URI`.

- [ ] **Step 1: Write failing unit tests** with an in-memory RSA keypair + signed RS256 ID tokens and fake fetch: auth URL contains state/nonce/code_challenge(S256); verify valid token, reject wrong nonce/issuer/audience/expired/tampered/unknown kid/alg=none; passwordGrant valid + invalid_grant -> KeycloakError(401); localUsername claim extraction + missing claim; logout URL with id_token_hint; config incomplete when enabled -> error.
- [ ] **Step 2: Run test → fail.**
- [ ] **Step 3: Implement config, env schema, `.env.example` placeholders, service with JWKS cache + Node crypto verification (RS/ES).**
- [ ] **Step 4: Run unit test → pass; typecheck.**
- [ ] **Step 5: Commit** (`feat: add keycloak oidc service and config`).

### Task 2: Web Keycloak login/callback/logout

**Files:**

- Create: `app/controllers/keycloak_auth_controller.ts`
- Modify: `app/controllers/session_controller.ts`, `start/routes.ts`, `app/middleware/inertia_middleware.ts`, `inertia/pages/auth/login.tsx`, `inertia/layouts/app.tsx`
- Test: `tests/functional/keycloak_auth.spec.ts`

**Interfaces:**

- Routes (guest): `GET /auth/keycloak` (`keycloak.login`), `GET /auth/keycloak/callback` (`keycloak.callback`), `GET /auth/keycloak/logout` (`keycloak.logout`).
- Shared Inertia prop `keycloakEnabled: boolean`.
- `SessionController.store` when enabled → redirect `/auth/keycloak` (no local password verification).
- `SessionController.destroy` remains local logout; when enabled UI uses `/auth/keycloak/logout` anchor; controller local logout + Keycloak end-session redirect.

- [ ] **Step 1: Write failing functional tests** with mocked Keycloak fetch + signed ID token: `/auth/keycloak` 302 with state/nonce/code_challenge to mock auth endpoint; callback with valid state+code logs in local user (role unchanged), redirects `/dashboard`, `/dashboard` 200; callback wrong state redirects `/login`; unknown local user claim rejected; local `POST /login` rejected/redirected to Keycloak; logout clears session and redirects to mock end_session URL; disabled mode existing login tests still pass.
- [ ] **Step 2: Run tests → fail.**
- [ ] **Step 3: Implement controller/routes/session branch/shared prop/UI login button + logout anchor; hide local form when enabled.**
- [ ] **Step 4: Run tests + typecheck/lint.**
- [ ] **Step 5: Commit** (`feat: add keycloak web login and logout`).

### Task 3: Mobile API Keycloak password grant

**Files:**

- Modify: `app/controllers/mobile_auth_controller.ts`
- Test: extend `tests/functional/mobile_auth.spec.ts` or new `tests/functional/keycloak_mobile_auth.spec.ts`

**Interfaces:**

- When `KeycloakService.isEnabled()`: `POST /api/mobile/login` validates input + existing rate limit, calls `KeycloakService.passwordGrant(config, username, password)`, verifies ID token, maps claim to local `users.username` case-insensitive, checks local role allowed (`superadmin`, `procurement`), issues same `pot_` token response.
- Errors: invalid Keycloak credentials → 401 generic; unknown local user → 403; disallowed role → 403 existing message; Keycloak/config unavailable → 503; too many attempts → 429 unchanged.

- [ ] **Step 1: Write failing functional tests** with mocked fetch: valid login returns token usable on `/api/mobile/me`; local role preserved; wrong password 401; unknown local user 403; main_warehouse_staff 403; misconfigured/unreachable 503; disabled mode existing tests pass.
- [ ] **Step 2: Run tests → fail.**
- [ ] **Step 3: Implement controller branch.**
- [ ] **Step 4: Run tests → pass.**
- [ ] **Step 5: Commit** (`feat: authenticate mobile login through keycloak`).

### Task 4: Docs, verification, deploy

**Files:**

- Modify: `docs/deployment-sumopod.md` (Keycloak client config, redirect URIs, Direct Access Grant, env template, how to enable), `docs/business-logic.md` (auth section), `docs/mobile-apk.md` (APK login via Keycloak backend, no APK rebuild), `docs/progress.md`, spec/plan status.

- [ ] **Step 1: Run full verification** (`typecheck`, `lint`, `npm test`, `build`, native builds + E2E; optional local mock Keycloak browser/curl smoke).
- [ ] **Step 2: Update docs with verification results and env table.**
- [ ] **Step 3: Commit & push; deploy debug Sumopod with default disabled unless user supplies real Keycloak env.**
