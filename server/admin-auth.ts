import type { Context, Next } from 'hono'
import { createHash, timingSafeEqual } from 'node:crypto'

function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}

/** Constant-time compare against ADMIN_PASSWORD. */
export function checkAdminKey(candidate: string | undefined): boolean {
  const secret = process.env.ADMIN_PASSWORD
  if (!secret || !candidate) {
    return false
  }
  return timingSafeEqual(sha256(candidate), sha256(secret))
}

export async function requireAdmin(c: Context, next: Next) {
  if (!checkAdminKey(c.req.header('x-admin-key'))) {
    return c.json({ error: 'unauthorized' }, 401)
  }
  await next()
}
