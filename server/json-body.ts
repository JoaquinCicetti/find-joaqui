import type { Context } from 'hono'

export type JsonBody = Record<string, unknown>

/** A missing or malformed body reads as {} so each route validates one shape. */
export async function readJson(c: Context): Promise<JsonBody> {
  const body: unknown = await c.req.json().catch(() => null)
  if (body == null || typeof body !== 'object') {
    return {}
  }
  return body as JsonBody
}
