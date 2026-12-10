import exifr from 'exifr'
import type { MediaKind, MediaRecord } from '../data/panoramas'
import type { JoaquiLocation } from '../game/joaqui'

// The shared secret lives in sessionStorage after login and rides on every
// admin request as x-admin-key.
const KEY_STORE = 'joaqui-admin-key'
export const getAdminKey = (): string =>
  sessionStorage.getItem(KEY_STORE) ?? ''
const setAdminKey = (k: string) => sessionStorage.setItem(KEY_STORE, k)
export const clearAdminKey = (): void => sessionStorage.removeItem(KEY_STORE)

/** Verify the password server-side; on success, remember it for this tab. */
export async function login(password: string): Promise<boolean> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
  })
  if (res.ok) {
    setAdminKey(password)
    return true
  }
  return false
}

function authHeaders(): Record<string, string> {
  return { 'content-type': 'application/json', 'x-admin-key': getAdminKey() }
}

export async function saveLocation(
  id: string,
  loc: JoaquiLocation,
): Promise<void> {
  const res = await fetch('/api/admin/location', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ id, loc }),
  })
  if (!res.ok) throw new Error(`save location failed (${res.status})`)
}

/** Rename a shot. Empty strings clear the override and restore GPS matching. */
export async function savePlace(
  id: string,
  place: string,
  country: string,
): Promise<void> {
  const res = await fetch('/api/admin/place', {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify({ id, place, country }),
  })
  if (!res.ok) throw new Error(`save place failed (${res.status})`)
}

export async function deleteMedia(id: string): Promise<void> {
  const res = await fetch(`/api/admin/media?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'x-admin-key': getAdminKey() },
  })
  if (!res.ok) throw new Error(`delete failed (${res.status})`)
}

// ---- EXIF ----

export interface ExifResult {
  lat?: number
  lng?: number
  /** YYYY-MM */
  date?: string
}

/** Pull GPS + capture date from a file, all fields optional (Apple exports
 *  often strip GPS — the UI falls back to manual entry). */
export async function readExif(file: File): Promise<ExifResult> {
  const gps = await exifr.gps(file).catch(() => null)
  const meta = await exifr
    .parse(file, ['DateTimeOriginal', 'CreateDate'])
    .catch(() => null)
  const d: unknown = meta?.DateTimeOriginal ?? meta?.CreateDate
  const date =
    d instanceof Date && !Number.isNaN(d.getTime())
      ? d.toISOString().slice(0, 7)
      : undefined
  return { lat: gps?.latitude, lng: gps?.longitude, date }
}

export interface UploadMeta {
  kind: MediaKind
  lat: number
  lng: number
  /** YYYY-MM */
  date: string
}

/** Sends the original; the server stores it with its display copy and thumbnails. */
export async function uploadMedia(
  file: File,
  meta: UploadMeta,
): Promise<MediaRecord> {
  const form = new FormData()
  form.set('file', file)
  form.set('kind', meta.kind)
  form.set('lat', String(meta.lat))
  form.set('lng', String(meta.lng))
  form.set('date', meta.date)

  const res = await fetch('/api/admin/upload', {
    method: 'POST',
    headers: { 'x-admin-key': getAdminKey() },
    body: form,
  })
  if (!res.ok) throw new Error(`upload failed (${res.status})`)
  return res.json()
}

/** Aspect-ratio guess: equirectangular 360s are ~2:1. */
export async function guessKind(file: File): Promise<MediaKind> {
  try {
    const b = await createImageBitmap(file)
    const ratio = b.width / b.height
    b.close?.()
    return ratio >= 1.8 ? '360' : 'photo'
  } catch {
    return 'photo'
  }
}
