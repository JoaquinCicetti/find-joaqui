# Buscando al Joaqui 🔍

A *Where's Wally?*-style game hidden inside a collection of aerial 360°
panoramas. A dark interactive globe (MapLibre GL) holds every shot; Joaqui is
hiding somewhere in each one. Players explore the panorama (Photo Sphere
Viewer), tap where they think he is, and score up to 1000 points per round by
distance — angular distance on the sphere for 360° panos, normalized image
distance for flat photos. Top scores land on a global leaderboard.

## Run locally

```bash
pnpm install
pnpm dev        # vite on :5173 + the API server on :8788
```

The server keeps everything in `DATA_DIR` (default `.data`): `db.json` holds
the media records, Joaqui's hiding spots and the leaderboard, and `media/`
holds the images. Copy it from the server (`/data/find-joaqui`) to work with real data, or
start empty and upload through `?admin`. Put `ADMIN_PASSWORD` in `.env.local`.

## Runtime CMS

Media is **not** committed to git. The site reads the whole library at runtime
from `GET /api/media`, so a new upload is live immediately with no redeploy.

### Admin (upload + place Joaqui)

Open the site with `?admin` (or `?calibrate`), then log in with `ADMIN_PASSWORD`.
A login lasts twelve hours or until the server restarts. After five failed attempts
in fifteen minutes the server refuses that visitor.

With `ADMIN_TOTP_SECRET` set, the login also asks for a code from an authenticator
app. It is optional: without it the password is enough. The lab's
`infra/coolify/two-factor.sh find-joaqui` turns it on and off.


1. **Subir fotos**: drag in JPEG/PNG/WebP. GPS + date are read from EXIF in the
   browser (editable, with manual entry when a shot has no GPS). The server
   stores the original plus a WebP display copy (4096 px for 360s, 3840 px for
   photos), a 480 px thumb and a 128 px micro.
2. **Place Joaqui**: step through shots (arrows / dropdown) and click where he
   hides. 360° panos store viewer angles (yaw/pitch), photos store normalized
   x/y. Placement saves to the server immediately (and keeps a localStorage
   draft as backup). Only placed shots are playable.
3. **Borrar foto** removes a shot's record and its files.
4. New places: add the name to the `PLACES` list in `src/data/panoramas.ts`
   (images are matched to places by GPS distance at runtime).

## Deploy

The `Dockerfile` builds the site and runs the server on port 8080 with
`DATA_DIR=/data`; mount a volume there. It runs as an app in
[the lab](https://github.com/JoaquinCicetti/portfolio), which deploys it with
Coolify on push to `main`. Set `ADMIN_PASSWORD`; `pnpm test` runs the login's tests.

## Analytics

The lab's tracker counts visits, games started and finished, and saved scores,
with no cookies and without the player's name. It is not loaded in admin mode,
and on any host but the live one it sends nothing.

## Brand

All colors live in `src/styles/global.css` under `@theme` — change
`--color-accent` (and its `-deep` / `-soft` variants) to re-skin.

## Stack

- Vite + React + TypeScript, Tailwind CSS v4
- MapLibre GL JS (globe projection) + OpenFreeMap vector tiles — no API keys
- @photo-sphere-viewer/core + markers-plugin for the 360° stages (lazy-loaded)
- Hono on Node: one JSON file for media records, hiding spots and scores;
  images on disk, resized with sharp at upload. Runtime CMS via `?admin`
- Fraunces (display serif) · Manrope (UI) · IBM Plex Mono (coordinates)
