import { Hono } from 'hono'
import { readJson } from '../json-body.ts'
import { checkAdminKey, requireAdmin } from '../admin-auth.ts'
import { removeMedia } from '../media-files.ts'
import { readDatabase, updateDatabase } from '../store.ts'
import { uploadRoute } from './upload.ts'

function isLocation(value: unknown): boolean {
  if (value == null || typeof value !== 'object') {
    return false
  }
  const loc = value as Record<string, unknown>
  const isSphere = typeof loc.yaw === 'number' && typeof loc.pitch === 'number'
  const isFlat = typeof loc.x === 'number' && typeof loc.y === 'number'
  return isSphere || isFlat
}

/** An empty override clears it, which returns the shot to GPS matching. */
function cleanOverride(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

export function adminRoutes() {
  const app = new Hono()

  app.post('/login', async (c) => {
    const { password } = await readJson(c)
    if (!checkAdminKey(typeof password === 'string' ? password : undefined)) {
      return c.json({ ok: false }, 401)
    }
    return c.json({ ok: true })
  })

  app.use('*', requireAdmin)
  app.route('/upload', uploadRoute())

  app.put('/location', async (c) => {
    const { id, loc } = await readJson(c)
    if (typeof id !== 'string' || !id || !isLocation(loc)) {
      return c.json({ error: 'invalid id or location' }, 400)
    }
    await updateDatabase((db) => {
      db.locations[id] = loc
    })
    return c.json({ ok: true })
  })

  app.put('/place', async (c) => {
    const { id, place, country } = await readJson(c)
    if (typeof id !== 'string') {
      return c.json({ error: 'missing id' }, 400)
    }
    const record = readDatabase().media[id]
    if (!record) {
      return c.json({ error: 'unknown media id' }, 404)
    }
    const next = { ...record }
    if (place !== undefined) {
      next.place = cleanOverride(place)
    }
    if (country !== undefined) {
      next.country = cleanOverride(country)
    }
    await updateDatabase((db) => {
      db.media[id] = next
    })
    return c.json({ ok: true, place: next.place ?? null })
  })

  app.delete('/media', async (c) => {
    const id = c.req.query('id') ?? ''
    const record = readDatabase().media[id]
    if (!record) {
      return c.json({ error: 'unknown media id' }, 404)
    }
    await updateDatabase((db) => {
      delete db.media[id]
      delete db.locations[id]
    })
    await removeMedia(record)
    return c.json({ ok: true })
  })

  return app
}
