import { serveStatic } from '@hono/node-server/serve-static'
import type { Hono } from 'hono'
import { MEDIA_DIR } from './media-files.ts'

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Media files are named by id and never change, so caches may keep them forever. */
export function serveMedia(app: Hono) {
  app.use('/media/*', async (c, next) => {
    await next()
    if (c.res.ok) {
      c.header('Cache-Control', IMMUTABLE)
    }
  })
  app.use(
    '/media/*',
    serveStatic({ root: MEDIA_DIR, rewriteRequestPath: (path) => path.slice('/media'.length) }),
  )
  app.get('/media/*', (c) => c.notFound())
}

export function serveApp(app: Hono) {
  app.use('/assets/*', async (c, next) => {
    await next()
    if (c.res.ok) {
      c.header('Cache-Control', IMMUTABLE)
    }
  })
  app.use('*', serveStatic({ root: 'dist' }))
  app.get('*', serveStatic({ path: 'dist/index.html' }))
}
