import { serve } from '@hono/node-server'
import { mkdir } from 'node:fs/promises'
import { Hono } from 'hono'
import { MEDIA_DIR } from './media-files.ts'
import { adminRoutes } from './routes/admin.ts'
import { publicRoutes } from './routes/public.ts'
import { serveApp, serveMedia } from './static.ts'
import { loadDatabase } from './store.ts'

await loadDatabase()
await mkdir(MEDIA_DIR, { recursive: true })

const app = new Hono()
app.route('/api', publicRoutes())
app.route('/api/admin', adminRoutes())
serveMedia(app)
if (process.env.NODE_ENV === 'production') {
  serveApp(app)
}

const port = Number(process.env.PORT ?? 8788)
serve({ fetch: app.fetch, port })
console.log(`find-joaqui listening on :${port}`)
