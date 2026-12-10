import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { MediaRecord, ScoreEntry } from '../shared/media.ts'

export interface Database {
  media: Record<string, MediaRecord>
  locations: Record<string, unknown>
  scores: Record<string, ScoreEntry>
}

export const DATA_DIR = process.env.DATA_DIR ?? '.data'
const DB_FILE = join(DATA_DIR, 'db.json')

let database: Database = { media: {}, locations: {}, scores: {} }
let lastWrite = Promise.resolve()

export async function loadDatabase() {
  await mkdir(DATA_DIR, { recursive: true })
  try {
    const text = await readFile(DB_FILE, 'utf8')
    database = { ...database, ...JSON.parse(text) }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  }
}

export function readDatabase(): Database {
  return database
}

export function updateDatabase(change: (db: Database) => void): Promise<void> {
  change(database)
  lastWrite = lastWrite.then(persist)
  return lastWrite
}

async function persist() {
  const tmp = `${DB_FILE}.tmp`
  await writeFile(tmp, JSON.stringify(database))
  await rename(tmp, DB_FILE)
}
