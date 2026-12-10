import { serveStatic } from '@hono/node-server/serve-static'
import type { Context, Hono } from 'hono'
import { MEDIA_DIR } from './media-files.ts'

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Never answer a missing file with index.html: caches would keep HTML under its URL. */
function notFound(c: Context) {
  c.header('Cache-Control', 'no-store')
  return c.notFound()
}

/** Media files are named by id and never change, so caches may keep them forever. */
export function serveMedia(app: Hono) {
  app.use(
    '/media/*',
    serveStatic({
      root: MEDIA_DIR,
      rewriteRequestPath: (path) => path.slice('/media'.length),
      onFound: (_path, c) => c.header('Cache-Control', IMMUTABLE),
    }),
  )
  app.get('/media/*', notFound)
}

export function serveApp(app: Hono) {
  app.use(
    '/assets/*',
    serveStatic({
      root: 'dist',
      onFound: (_path, c) => c.header('Cache-Control', IMMUTABLE),
    }),
  )
  app.get('/assets/*', notFound)
  app.use('*', serveStatic({ root: 'dist' }))
  app.get('*', serveStatic({ path: 'dist/index.html' }))
}
