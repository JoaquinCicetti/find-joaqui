import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { MediaKind, MediaRecord } from '../../shared/media.ts'
import { mediaPaths, writeMedia } from '../media-files.ts'
import { updateDatabase } from '../store.ts'

const MAX_UPLOAD_BYTES = 80 * 1024 * 1024
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

function isKind(value: unknown): value is MediaKind {
  return value === '360' || value === 'photo'
}

export function uploadRoute() {
  const app = new Hono()
  app.use('*', bodyLimit({ maxSize: MAX_UPLOAD_BYTES }))

  app.post('/', async (c) => {
    const form = await c.req.parseBody()
    const file = form.file
    const kind = form.kind
    const lat = Number(form.lat)
    const lng = Number(form.lng)
    const date = String(form.date ?? '')
    if (!(file instanceof File) || !isKind(kind)) {
      return c.json({ error: 'missing file or kind' }, 400)
    }
    const extension = EXTENSIONS[file.type]
    const hasPosition = Number.isFinite(lat) && Number.isFinite(lng)
    if (!extension || !hasPosition || !/^\d{4}-\d{2}$/.test(date)) {
      return c.json({ error: 'invalid file type, position or date' }, 400)
    }

    const id = crypto.randomUUID()
    const paths = mediaPaths(kind, id, extension)
    const original = Buffer.from(await file.arrayBuffer())
    await writeMedia(paths, original, kind)

    const record: MediaRecord = { id, kind, file: file.name, lat, lng, date, ...paths }
    await updateDatabase((db) => {
      db.media[id] = record
    })
    return c.json(record)
  })

  return app
}
