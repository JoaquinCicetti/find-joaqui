import type { Context, Next } from 'hono'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createTwoFactor } from './two-factor.ts'

const SESSION_MS = 12 * 3600 * 1000

/** Off until ADMIN_TOTP_SECRET is set. */
export const twoFactor = createTwoFactor(process.env.ADMIN_TOTP_SECRET ?? '')

/** Live sessions by key, held in memory: restarting the server ends them. */
const sessions = new Map<string, number>()

function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}

/** Constant-time compare against ADMIN_PASSWORD. */
function checkPassword(candidate: unknown): boolean {
  const secret = process.env.ADMIN_PASSWORD
  if (!secret || typeof candidate !== 'string' || !candidate) {
    return false
  }
  return timingSafeEqual(sha256(candidate), sha256(secret))
}

/** The code is only looked at after the right password, so a guess cannot use one up. */
export function checkLogin(password: unknown, code: unknown): boolean {
  return checkPassword(password) && twoFactor.accepts(code)
}

export function startSession(): string {
  const now = Date.now()
  for (const [key, expires] of sessions) {
    if (expires <= now) {
      sessions.delete(key)
    }
  }
  const key = randomBytes(32).toString('hex')
  sessions.set(key, now + SESSION_MS)
  return key
}

export async function requireAdmin(c: Context, next: Next) {
  const expires = sessions.get(c.req.header('x-admin-key') ?? '')
  if (expires === undefined || expires <= Date.now()) {
    return c.json({ error: 'unauthorized' }, 401)
  }
  await next()
}
