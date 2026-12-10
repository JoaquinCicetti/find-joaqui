export type MediaKind = '360' | 'photo'

/** One stored shot. URLs are site-relative paths under /media. */
export interface MediaRecord {
  id: string
  kind: MediaKind
  file: string
  originalUrl: string
  /** Downscaled WebP the viewer loads. */
  displayUrl: string
  thumbUrl: string
  microUrl: string
  lat: number
  lng: number
  /** YYYY-MM */
  date: string
  /** Manual place-name override; falls back to GPS matching when absent. */
  place?: string
  /** Country in English, localized for display by countryName() in i18n. */
  country?: string
}

export interface ScoreEntry {
  score: number
  /** Run duration in seconds, when the client sent a valid one. */
  time: number | null
}
