// Copies the Vercel-era data into a data folder the server can use:
// Upstash Redis → db.json, Vercel Blob files → media/, plus the WebP display
// copies Vercel's image optimizer used to make on the fly.
//
//   node --env-file=.env.local scripts/migrate-from-vercel.mjs --dry
//   node --env-file=.env.local scripts/migrate-from-vercel.mjs
//
// Safe to re-run: files already copied are skipped, db.json is rebuilt.
// DATA_DIR defaults to .data (the local dev server's folder).

import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import sharp from 'sharp'

const DRY = process.argv.includes('--dry')
const DATA_DIR = process.env.DATA_DIR ?? '.data'
const MEDIA_DIR = join(DATA_DIR, 'media')
const DISPLAY_WIDTH = { 360: 4096, photo: 3840 }
const PARALLEL_DOWNLOADS = 4

const REDIS_URL = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
if (!REDIS_URL || !REDIS_TOKEN) {
  console.error('Missing KV_REST_API_URL / KV_REST_API_TOKEN (see .env.local).')
  process.exit(1)
}

async function redis(...command) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${REDIS_TOKEN}` },
    body: JSON.stringify(command),
  })
  if (!res.ok) {
    throw new Error(`redis ${command[0]}: ${res.status}`)
  }
  const { result } = await res.json()
  return result
}

function pairs(flat) {
  const entries = []
  for (let i = 0; i < flat.length; i += 2) {
    entries.push([flat[i], flat[i + 1]])
  }
  return entries
}

function parse(value) {
  return typeof value === 'string' ? JSON.parse(value) : value
}

/** https://…blob.vercel-storage.com/panos/x.jpg → /media/panos/x.jpg */
function localUrl(blobUrl) {
  return `/media${decodeURIComponent(new URL(blobUrl).pathname)}`
}

function displayUrl(record) {
  const folder = record.kind === '360' ? 'panos' : 'photos'
  return `/media/${folder}/display/${record.id}.webp`
}

function fileFor(url) {
  return join(MEDIA_DIR, url.slice('/media/'.length))
}

async function download(blobUrl) {
  const file = fileFor(localUrl(blobUrl))
  if (existsSync(file)) {
    return
  }
  const res = await fetch(blobUrl)
  if (!res.ok) {
    throw new Error(`download ${blobUrl}: ${res.status}`)
  }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, Buffer.from(await res.arrayBuffer()))
}

async function makeDisplayCopy(record) {
  const file = fileFor(displayUrl(record))
  if (existsSync(file)) {
    return
  }
  const original = fileFor(localUrl(record.blobUrl))
  const width = DISPLAY_WIDTH[record.kind]
  const resized = sharp(original).rotate().resize({ width, withoutEnlargement: true })
  await mkdir(dirname(file), { recursive: true })
  await resized.webp({ quality: 82 }).toFile(file)
}

async function copyRecord(old) {
  await download(old.blobUrl)
  await download(old.thumbUrl)
  await download(old.microUrl)
  await makeDisplayCopy(old)
  const { blobUrl, thumbUrl, microUrl, ...rest } = old
  return {
    ...rest,
    originalUrl: localUrl(blobUrl),
    displayUrl: displayUrl(old),
    thumbUrl: localUrl(thumbUrl),
    microUrl: localUrl(microUrl),
  }
}

async function inBatches(items, size, work) {
  const results = []
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size)
    results.push(...(await Promise.all(batch.map(work))))
    console.log(`  ${results.length}/${items.length}`)
  }
  return results
}

async function readScores() {
  const ranked = pairs(await redis('ZRANGE', 'joaqui:leaderboard', '0', '-1', 'WITHSCORES'))
  const times = Object.fromEntries(pairs(await redis('HGETALL', 'joaqui:times')))
  const scores = {}
  for (const [name, score] of ranked) {
    const time = times[name] == null ? null : Number(times[name])
    scores[name] = { score: Number(score), time }
  }
  return scores
}

const media = pairs(await redis('HGETALL', 'joaqui:media')).map(([, v]) => parse(v))
const locationPairs = pairs(await redis('HGETALL', 'joaqui:locations'))
const locations = Object.fromEntries(locationPairs.map(([id, v]) => [id, parse(v)]))
const scores = await readScores()
console.log(
  `${media.length} shots · ${locationPairs.length} hiding spots · ` +
    `${Object.keys(scores).length} players → ${DATA_DIR}`,
)
if (DRY) {
  process.exit(0)
}

const records = await inBatches(media, PARALLEL_DOWNLOADS, copyRecord)
const db = { media: Object.fromEntries(records.map((r) => [r.id, r])), locations, scores }
await writeFile(join(DATA_DIR, 'db.json'), JSON.stringify(db))
console.log('✓ wrote db.json')
