import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// Neither touches the login, and both would reach the disk.
vi.mock('../media-files.ts', () => ({ removeMedia: vi.fn() }))
vi.mock('./upload.ts', async () => {
  const { Hono } = await import('hono')
  return { uploadRoute: () => new Hono() }
})

const PASSWORD = 'test-password'
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
const NOW = '2005-03-18T01:58:29Z'
const CODE = '081804'
const SESSION_MS = 12 * 3600 * 1000

interface Login {
  password?: string
  code?: string
}

/** The secret is read when the server starts, so each test starts its own. */
async function startServer(secret: string) {
  vi.resetModules()
  vi.stubEnv('ADMIN_PASSWORD', PASSWORD)
  vi.stubEnv('ADMIN_TOTP_SECRET', secret)
  const { adminRoutes } = await import('./admin.ts')
  return adminRoutes()
}

type Server = Awaited<ReturnType<typeof startServer>>

function login(server: Server, body: Login, client = '203.0.113.7') {
  return server.request('/login', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': client },
    body: JSON.stringify(body),
  })
}

async function keyFrom(response: Response): Promise<string> {
  const { key } = await response.json()
  return key
}

/** An unknown shot answers 404, and only to a logged-in admin. */
async function reachAdmin(server: Server, key: string): Promise<number> {
  const response = await server.request('/media?id=none', {
    method: 'DELETE',
    headers: { 'x-admin-key': key },
  })
  return response.status
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('with two-factor off', () => {
  test('the password alone opens a session that reaches the admin', async () => {
    const server = await startServer('')
    const key = await keyFrom(await login(server, { password: PASSWORD }))
    expect(await reachAdmin(server, key)).toBe(404)
  })

  test('the login page is told not to ask for a code', async () => {
    const server = await startServer('')
    const response = await server.request('/login')
    expect(await response.json()).toEqual({ twoFactor: false })
  })
})

test.each([[''], [PASSWORD], ['made-up']])(
  'the key "%s" reaches nothing',
  async (key) => {
    const server = await startServer('')
    expect(await reachAdmin(server, key)).toBe(401)
  },
)

test('a session ends after twelve hours', async () => {
  const server = await startServer('')
  const key = await keyFrom(await login(server, { password: PASSWORD }))
  vi.advanceTimersByTime(SESSION_MS)
  expect(await reachAdmin(server, key)).toBe(401)
})

test('the sixth attempt in a row is refused, even with the right password', async () => {
  const server = await startServer('')
  for (let attempt = 0; attempt < 5; attempt++) {
    const wrong = await login(server, { password: 'wrong' })
    expect(wrong.status).toBe(401)
  }
  const refused = await login(server, { password: PASSWORD })
  expect(refused.status).toBe(429)
  expect(refused.headers.get('Retry-After')).toBe('900')
})

test('one visitor over the limit does not lock out another', async () => {
  const server = await startServer('')
  for (let attempt = 0; attempt < 6; attempt++) {
    await login(server, { password: 'wrong' })
  }
  const other = await login(server, { password: PASSWORD }, '198.51.100.4')
  expect(other.status).toBe(200)
})

describe('with two-factor on', () => {
  test('the password and the code open a session', async () => {
    const server = await startServer(SECRET)
    const key = await keyFrom(await login(server, { password: PASSWORD, code: CODE }))
    expect(await reachAdmin(server, key)).toBe(404)
  })

  test('the password alone opens nothing', async () => {
    const server = await startServer(SECRET)
    const response = await login(server, { password: PASSWORD })
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ error: 'wrong password or code' })
  })

  test('the login page is told to ask for a code', async () => {
    const server = await startServer(SECRET)
    const response = await server.request('/login')
    expect(await response.json()).toEqual({ twoFactor: true })
  })
})
