# 0001. Self-host in the lab

Status: accepted (2026-12-10)

## Context
Vercel Hobby was near its Blob storage and image-optimizer limits. The lab
(github.com/JoaquinCicetti/portfolio) runs apps on one Oracle VM behind
Cloudflare, deployed by Coolify.

## Decision
- One Node server (Hono) serves the API, the built site and `/media`.
- Data lives in one JSON file (`db.json`) instead of Redis. It is a few hundred
  records and one process writes it, so a database would only add a container.
- Images live on a volume. sharp makes the WebP display copy and thumbnails at
  upload, replacing Vercel's on-the-fly optimizer. Cloudflare caches `/media`.

## Consequences
- One container and one volume to back up.
- Writes are serialized in memory; running more than one instance would need a
  real database.
- `scripts/migrate-from-vercel.mjs` moves the old data and can be re-run.
