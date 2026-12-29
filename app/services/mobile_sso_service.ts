import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const MOBILE_HANDOFF_TTL_MS = 2 * 60 * 1000

type MobileHandoff = {
  userId: string
  codeChallenge: string
  expiresAt: number
}

const handoffs = new Map<string, MobileHandoff>()

function prune(now: number) {
  for (const [code, entry] of handoffs) {
    if (entry.expiresAt <= now) handoffs.delete(code)
  }
}

export function isSafeOpaqueToken(value: string, min = 16, max = 128) {
  return value.length >= min && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value)
}

export function isValidPkceChallenge(value: string) {
  return isSafeOpaqueToken(value, 43, 43)
}

export function createMobileHandoff(userId: string, codeChallenge: string, now = Date.now()) {
  prune(now)
  const code = randomBytes(32).toString('base64url')
  handoffs.set(code, {
    userId,
    codeChallenge,
    expiresAt: now + MOBILE_HANDOFF_TTL_MS,
  })
  return code
}

export function consumeMobileHandoff(code: string, codeVerifier: string, now = Date.now()) {
  const entry = handoffs.get(code)
  if (!entry) return null
  handoffs.delete(code)
  if (entry.expiresAt <= now) return null
  if (!isSafeOpaqueToken(codeVerifier, 43, 128)) return null
  const challenge = createHash('sha256').update(codeVerifier).digest('base64url')
  const actual = Buffer.from(challenge)
  const expected = Buffer.from(entry.codeChallenge)
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return entry.userId
}

export function resetMobileHandoffs() {
  handoffs.clear()
}
