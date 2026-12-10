import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, normalize } from 'node:path'
import sharp from 'sharp'
import type { MediaKind } from '../shared/media.ts'
import { DATA_DIR } from './store.ts'

export const MEDIA_DIR = join(DATA_DIR, 'media')
const URL_PREFIX = '/media/'

/** 360s are zoomed into, so they keep more pixels than flat photos. */
const DISPLAY_WIDTH: Record<MediaKind, number> = { '360': 4096, photo: 3840 }

export interface MediaPaths {
  originalUrl: string
  displayUrl: string
  thumbUrl: string
  microUrl: string
}

export function mediaPaths(kind: MediaKind, id: string, extension: string): MediaPaths {
  const folder = kind === '360' ? 'panos' : 'photos'
  return {
    originalUrl: `${URL_PREFIX}${folder}/${id}.${extension}`,
    displayUrl: `${URL_PREFIX}${folder}/display/${id}.webp`,
    thumbUrl: `${URL_PREFIX}${folder}/thumbs/${id}.jpg`,
    microUrl: `${URL_PREFIX}${folder}/thumbs/micro/${id}.jpg`,
  }
}

export function fileFor(url: string): string {
  if (!url.startsWith(URL_PREFIX)) {
    throw new Error(`not a media url: ${url}`)
  }
  const relative = normalize(url.slice(URL_PREFIX.length))
  if (relative.startsWith('..')) {
    throw new Error(`media url escapes the media folder: ${url}`)
  }
  return join(MEDIA_DIR, relative)
}

async function save(url: string, data: Buffer) {
  const file = fileFor(url)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, data)
}

export function displayImage(original: Buffer, kind: MediaKind): Promise<Buffer> {
  const width = DISPLAY_WIDTH[kind]
  const image = sharp(original).rotate()
  const resized = image.resize({ width, withoutEnlargement: true })
  return resized.webp({ quality: 82 }).toBuffer()
}

function thumbnail(original: Buffer, size: number): Promise<Buffer> {
  const image = sharp(original).rotate()
  const resized = image.resize({ width: size, height: size, fit: 'inside' })
  return resized.jpeg({ quality: 80 }).toBuffer()
}

export async function writeMedia(paths: MediaPaths, original: Buffer, kind: MediaKind) {
  const [display, thumb, micro] = await Promise.all([
    displayImage(original, kind),
    thumbnail(original, 480),
    thumbnail(original, 128),
  ])
  await save(paths.originalUrl, original)
  await save(paths.displayUrl, display)
  await save(paths.thumbUrl, thumb)
  await save(paths.microUrl, micro)
}

export async function removeMedia(paths: MediaPaths) {
  const urls = [paths.originalUrl, paths.displayUrl, paths.thumbUrl, paths.microUrl]
  await Promise.all(urls.map((url) => rm(fileFor(url), { force: true })))
}
