import { Hono } from 'hono'
import { readJson } from '../json-body.ts'
import { cleanName, isValidScore, submitScore, topScores } from '../leaderboard.ts'
import { readDatabase } from '../store.ts'

export function publicRoutes() {
  const app = new Hono()

  app.get('/health', (c) => c.json({ ok: true }))

  app.get('/media', (c) => {
    const { media, locations } = readDatabase()
    c.header('Cache-Control', 'public, max-age=0, s-maxage=10, stale-while-revalidate=60')
    return c.json({ media: Object.values(media), locations })
  })

  app.get('/scores', (c) => c.json({ top: topScores() }))

  app.post('/scores', async (c) => {
    const body = await readJson(c)
    const name = cleanName(body.name)
    const score = Math.round(Number(body.score))
    if (!name || !isValidScore(score)) {
      return c.json({ error: 'invalid name or score' }, 400)
    }
    await submitScore(name, score, Math.round(Number(body.time)))
    return c.json({ top: topScores() })
  })

  return app
}
