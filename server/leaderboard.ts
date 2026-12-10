import { readDatabase, updateDatabase } from './store.ts'

const TOP_SIZE = 20
const MAX_SCORE = 10_000
const MAX_TIME = 8 * 600

export interface RankedScore {
  name: string
  score: number
  time: number | null
}

export function topScores(): RankedScore[] {
  const entries = Object.entries(readDatabase().scores)
  const ranked = entries.map(([name, entry]) => ({ name, ...entry }))
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return ranked.slice(0, TOP_SIZE)
}

export function cleanName(raw: unknown): string {
  const collapsed = String(raw ?? '').trim().replace(/\s+/g, ' ')
  return collapsed.slice(0, 24)
}

export function isValidScore(score: number): boolean {
  return Number.isFinite(score) && score >= 0 && score <= MAX_SCORE
}

function validTime(time: number): number | null {
  if (Number.isFinite(time) && time >= 0 && time <= MAX_TIME) {
    return time
  }
  return null
}

/** Keeps a player's best run only: a lower score changes nothing. */
export async function submitScore(name: string, score: number, rawTime: number) {
  const previous = readDatabase().scores[name]
  if (previous && previous.score >= score) {
    return
  }
  const time = validTime(rawTime) ?? previous?.time ?? null
  await updateDatabase((db) => {
    db.scores[name] = { score, time }
  })
}
