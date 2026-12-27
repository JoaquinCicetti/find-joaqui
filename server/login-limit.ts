import type { Context } from 'hono'

const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 5
const MAX_TRACKED = 10_000

interface Attempts {
  count: number
  resetAt: number
}

const attemptsByClient = new Map<string, Attempts>()

/** Cloudflare sets this header itself, and the firewall only lets Cloudflare reach the origin. */
export function clientKey(c: Context): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown'
}

function dropExpired(now: number) {
  for (const [key, attempts] of attemptsByClient) {
    if (attempts.resetAt <= now) {
      attemptsByClient.delete(key)
    }
  }
}

/** Counts the attempt before the password is checked, so requests sent at once cannot outrun the limit. */
export function takeLoginAttempt(key: string): boolean {
  const now = Date.now()
  if (attemptsByClient.size >= MAX_TRACKED) {
    dropExpired(now)
  }

  const current = attemptsByClient.get(key)
  if (!current || current.resetAt <= now) {
    attemptsByClient.set(key, { count: 1, resetAt: now + WINDOW_MS })
    return true
  }

  current.count += 1
  return current.count <= MAX_ATTEMPTS
}

export function clearLoginAttempts(key: string): void {
  attemptsByClient.delete(key)
}

export function retryAfterSeconds(key: string): number {
  const resetAt = attemptsByClient.get(key)?.resetAt ?? Date.now()
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))
}
