import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { displaySrc, lowSrc, type MediaItem } from '../data/panoramas'
import {
  allLocations,
  isSphereLoc,
  MAX_ROUND_SCORE,
  pickRounds,
  playableItems,
  ROUND_SECONDS,
  scoreGuess,
  timeFactor,
  type GuessResult,
  type JoaquiLocation,
} from '../game/joaqui'
import {
  fetchTop,
  formatSeconds,
  submitScore,
  type ScoreEntry,
} from '../game/api'
import { reportEvent } from '../lib/analytics'
import { prefetchImage, warmPano } from '../lib/prefetch'
import { useLang } from '../i18n'
import { IconClose, IconSearch } from './icons'
import { PhotoStage, SphereStage, type StageMarker } from './JoaquiStage'
import { LeaderRow, LeaderSkeleton } from './LeaderRow'
import { PlayerAvatar } from './PlayerAvatar'

type Phase = 'intro' | 'guess' | 'reveal' | 'done'

export function GameOverlay({ onClose }: { onClose: () => void }) {
  const { t } = useLang()
  const g = t.g
  const locs = useMemo(() => allLocations(), [])
  const playable = useMemo(() => playableItems().length, [])

  const [phase, setPhase] = useState<Phase>('intro')
  const [rounds, setRounds] = useState<MediaItem[]>([])
  const [i, setI] = useState(0)
  const [guess, setGuess] = useState<JoaquiLocation | null>(null)
  const [scores, setScores] = useState<number[]>([])
  const [result, setResult] = useState<GuessResult | null>(null)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [timeUsed, setTimeUsed] = useState(0)

  const item = rounds[i]
  const total = scores.reduce((s, n) => s + n, 0)
  const remaining =
    deadline === null
      ? ROUND_SECONDS
      : Math.max(0, Math.ceil((deadline - now) / 1000))
  // what a perfect find is still worth right now — ticks down with the clock
  const maxNow = Math.round(MAX_ROUND_SCORE * timeFactor(remaining))

  const start = () => {
    const picked = pickRounds()
    // optimized shots are small — warm the whole round set up front
    // Warm PSV's own cache, not just the <img> cache — the sphere loads by
    // XHR-to-Blob and won't reuse a no-cors <img> entry. Warming the whole
    // round set up front is what lets the steady-state round change skip the
    // placeholder and dissolve straight from one panorama into the next.
    picked.forEach((r) => {
      warmPano(displaySrc(r))
      prefetchImage(lowSrc(r))
    })
    setRounds(picked)
    setI(0)
    setScores([])
    setGuess(null)
    setResult(null)
    setTimeUsed(0)
    setNow(Date.now())
    setDeadline(Date.now() + ROUND_SECONDS * 1000)
    setPhase('guess')
    reportEvent('game-start')
  }

  const confirm = () => {
    if (!guess || !item) return
    const truth = locs[item.id]
    const raw = scoreGuess(guess, truth)
    const r = { ...raw, points: Math.round(raw.points * timeFactor(remaining)) }
    if (deadline !== null) {
      // true seconds spent on the round (can exceed the clock), kept sane
      const start = deadline - ROUND_SECONDS * 1000
      const elapsed = Math.round((Date.now() - start) / 1000)
      setTimeUsed((t) => t + Math.min(600, Math.max(0, elapsed)))
    }
    setScores((s) => [...s, r.points])
    setResult(r)
    setPhase('reveal')
  }

  const next = () => {
    if (i + 1 < rounds.length) {
      setI(i + 1)
      setGuess(null)
      setResult(null)
      setNow(Date.now())
      setDeadline(Date.now() + ROUND_SECONDS * 1000)
      setPhase('guess')
    } else {
      setPhase('done')
      reportEvent('game-finish', { score: total, seconds: timeUsed })
    }
  }

  // tick the countdown while the player is guessing; once the clock bottoms
  // out the factor is floored, so there's no cutoff — take all the time you
  // want, it just won't be worth more than the floor
  useEffect(() => {
    if (phase !== 'guess') return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [phase, i])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // keep the next shot warm so advancing rounds never waits on a download
  useEffect(() => {
    const next = rounds[i + 1]
    if (next) {
      warmPano(displaySrc(next))
      prefetchImage(lowSrc(next))
    }
  }, [rounds, i])

  const markers: StageMarker[] = []
  if (guess) markers.push({ id: 'guess', kind: 'reticle', loc: guess })
  if (phase === 'reveal' && item && locs[item.id])
    markers.push({ id: 'truth', kind: 'truth', loc: locs[item.id] })

  return createPortal(
    <div
      className={`anim-fade fixed inset-0 z-50 ${
        phase === 'intro' || phase === 'done'
          ? 'bg-black/60 backdrop-blur-md'
          : 'bg-paper'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={g.introTitle}
    >
      {phase === 'intro' && (
        <IntroPanel playable={playable} onStart={start} onClose={onClose} />
      )}

      {(phase === 'guess' || phase === 'reveal') && item && (
        <div className="anim-fade absolute inset-0">
          {item.kind === '360' ? (
            <SphereStage
              item={item}
              markers={markers}
              onPick={phase === 'guess' ? setGuess : undefined}
              navbar={false}
              gyro
              focus={
                phase === 'reveal' && isSphereLoc(locs[item.id])
                  ? (locs[item.id] as { yaw: number; pitch: number })
                  : null
              }
            />
          ) : (
            <PhotoStage
              item={item}
              markers={markers}
              onPick={phase === 'guess' ? setGuess : undefined}
            />
          )}

          {/* HUD: one compact toolbar (round · timer · score · close), with
              the location chip as a second unit below the round card */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-start gap-3 p-6 pt-[max(1.5rem,env(safe-area-inset-top))]">
            <div className="flex w-full items-stretch gap-2 sm:gap-4">
              <span className="glass-chip flex items-center gap-2.5 rounded-full px-4 py-3 sm:px-6 sm:py-4">
                <span className="flex items-center gap-1" aria-hidden>
                  {rounds.map((_, n) => (
                    <i
                      key={n}
                      className={`h-1.5 w-1.5 rounded-full ${
                        n < i
                          ? 'bg-accent-soft'
                          : n === i
                            ? 'bg-ink'
                            : 'bg-white/20'
                      }`}
                    />
                  ))}
                </span>
                <span className="sr-only font-mono text-xs sm:not-sr-only">
                  {g.round(i + 1, rounds.length)}
                </span>
              </span>
              <span
                className={`glass-chip flex items-center justify-center gap-2 rounded-full px-3 font-mono text-sm tabular-nums sm:w-28 sm:px-0 ${
                  remaining <= 10 ? 'text-red-400/90' : 'text-ink-muted'
                }`}
              >
                <span>
                  {Math.floor(remaining / 60)}:
                  {String(remaining % 60).padStart(2, '0')}
                </span>
                <span
                  className={remaining <= 10 ? undefined : 'text-accent-soft'}
                >
                  {maxNow}
                </span>
              </span>
              <span className="glass-chip flex items-center justify-center rounded-full px-3 sm:w-28 sm:px-0">
                <span className="font-display text-lg font-medium text-accent-soft">
                  {total}
                </span>
                <span className="ms-1.5 font-mono text-[10px] tracking-wider text-ink-muted uppercase">
                  pts
                </span>
              </span>
              <button
                onClick={onClose}
                aria-label={g.close}
                className="glass-chip pointer-events-auto ms-auto grid w-[42px] shrink-0 cursor-pointer place-items-center rounded-full text-ink-muted hover:text-ink sm:w-[50px]"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
            <span className="glass-chip rounded-full px-4 py-2 text-[11px] text-ink-muted sm:px-6">
              {item.place}
            </span>
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-5">
            {phase === 'guess' && (
              <>
                <span className="glass-chip anim-fade rounded-full px-4 py-2 text-sm text-ink-muted">
                  {guess ? g.adjustHint : g.tapHint}
                </span>
                {guess && (
                  <button
                    onClick={confirm}
                    className="btn-primary anim-rise pointer-events-auto px-8 py-3 shadow-lg"
                  >
                    {g.confirm}
                  </button>
                )}
              </>
            )}
            {phase === 'reveal' && result && (
              <div className="glass anim-rise pointer-events-auto flex flex-col items-center gap-2 rounded-2xl px-8 py-5 text-center">
                <p className="font-display text-2xl font-medium text-accent-soft">
                  {g.points(result.points)}
                </p>
                <p className="text-sm text-ink-muted">
                  {(
                    result.kind === '360'
                      ? result.deg <= 4
                      : result.pct <= 2
                  )
                    ? g.found
                    : result.kind === '360'
                      ? g.away360(result.deg.toFixed(0))
                      : g.awayPhoto(result.pct.toFixed(0))}
                </p>
                <p className="font-mono text-xs text-ink-muted">
                  Total: <span className="text-accent-soft">{total}</span>
                </p>
                <button onClick={next} className="btn-primary mt-1 px-8">
                  {g.next}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {phase === 'done' && (
        <DonePanel
          total={total}
          time={timeUsed}
          rounds={rounds}
          scores={scores}
          onAgain={start}
          onClose={onClose}
        />
      )}
    </div>,
    document.body,
  )
}

function IntroPanel({
  playable,
  onStart,
  onClose,
}: {
  playable: number
  onStart: () => void
  onClose: () => void
}) {
  const { t } = useLang()
  const g = t.g
  const [top, setTop] = useState<ScoreEntry[] | null>(null)
  useEffect(() => {
    fetchTop().then(({ top }) => setTop(top))
  }, [])
  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4">
      <div
        className="glass anim-scale my-auto w-[min(100%,26rem)] rounded-3xl p-7 text-center"
        style={{ animationDelay: '60ms' }}
      >
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full border border-white/10 bg-white/[0.04] shadow-[0_0_44px_rgba(157,177,217,0.22)]">
          <IconSearch className="h-9 w-9 text-accent-soft/75" />
        </div>
        <h2 className="font-display mt-4 text-3xl font-medium">
          {g.introTitle}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          {g.introBody(playable)}
        </p>
        <ol className="mx-auto mt-5 flex max-w-xs flex-col gap-2 text-left text-sm text-ink-muted">
          {[g.how1, g.how2, g.how3].map((how, n) => (
            <li key={n} className="flex items-start gap-3">
              <span className="glass-chip grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-[10px] text-accent-soft">
                {n + 1}
              </span>
              {how}
            </li>
          ))}
        </ol>
        {(top === null || top.length > 0) && (
          <div className="mt-6 text-left">
            <p className="text-xs tracking-widest text-ink-muted uppercase">
              {g.board}
            </p>
            {top === null ? (
              <LeaderSkeleton rows={5} className="mt-2" />
            ) : (
              <ol className="mt-2 flex flex-col gap-1.5">
                {top.slice(0, 5).map((e, n) => (
                  <LeaderRow
                    key={`${e.name}-${n}`}
                    entry={e}
                    rank={n + 1}
                    me={localStorage.getItem('joaqui-name')}
                  />
                ))}
              </ol>
            )}
          </div>
        )}
        <div className="mt-7 flex items-center justify-center gap-3">
          <button onClick={onClose} className="btn-ghost">
            {g.later}
          </button>
          <button onClick={onStart} className="btn-primary px-8">
            {g.start}
          </button>
        </div>
      </div>
    </div>
  )
}

function DonePanel({
  total,
  time,
  rounds,
  scores,
  onAgain,
  onClose,
}: {
  total: number
  time: number
  rounds: MediaItem[]
  scores: number[]
  onAgain: () => void
  onClose: () => void
}) {
  const { t } = useLang()
  const g = t.g
  const [name, setName] = useState(
    () => localStorage.getItem('joaqui-name') ?? '',
  )
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'local'>(
    'idle',
  )
  const [top, setTop] = useState<ScoreEntry[] | null>(null)
  // the visitor's freshly saved row gets a few seconds of hopping
  const [celebrate, setCelebrate] = useState(false)

  useEffect(() => {
    fetchTop().then(({ top }) => setTop(top))
  }, [])

  useEffect(() => {
    if (!celebrate) return
    const t = setTimeout(() => setCelebrate(false), 4000)
    return () => clearTimeout(t)
  }, [celebrate])

  // personal record, shown next to the play button on the main page
  useEffect(() => {
    const prev = Number(localStorage.getItem('joaqui-best') ?? 0)
    if (total > prev) localStorage.setItem('joaqui-best', String(total))
  }, [total])

  const save = async () => {
    const clean = name.trim().slice(0, 24)
    if (!clean || state === 'saving') return
    localStorage.setItem('joaqui-name', clean)
    setState('saving')
    const { top, remote } = await submitScore(clean, total, time)
    setTop(top)
    setState(remote ? 'saved' : 'local')
    setCelebrate(true)
    if (remote) reportEvent('score-saved', { score: total })
  }
  const clean = name.trim()
  const saved = state === 'saved' || state === 'local'

  return (
    <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4">
      <div className="glass anim-scale w-[min(100%,26rem)] rounded-3xl p-7">
        <h2 className="font-display text-center text-2xl font-medium">
          {g.results}
        </h2>
        <p className="mt-1 text-center text-xs tracking-widest text-ink-muted uppercase">
          {g.total}
        </p>
        <p className="font-display mt-1 text-center text-5xl font-medium text-accent-soft">
          {total}
        </p>
        <p className="mt-1 text-center font-mono text-xs text-ink-muted">
          {formatSeconds(time)}
        </p>

        {/* per-round breakdown of where the points came from */}
        {scores.length > 0 && (
          <ol className="mt-5 flex flex-col divide-y divide-white/5">
            {rounds.map((r, n) => (
              <li
                key={r.id}
                className="flex items-baseline justify-between gap-3 py-1.5 text-sm"
              >
                <span className="min-w-0 truncate">
                  <span className="font-mono text-xs text-ink-muted">
                    {n + 1}.{' '}
                  </span>
                  {r.place}
                </span>
                <span
                  className={`shrink-0 font-mono text-xs ${
                    scores[n] === 1000 ? 'text-accent-soft' : 'text-ink-muted'
                  }`}
                >
                  {scores[n] ?? 0}
                </span>
              </li>
            ))}
          </ol>
        )}

        {state === 'idle' || state === 'saving' ? (
          <div className="mt-6 flex items-center gap-2">
            {/* the bot is the name: it changes as you type, dozes while the
                field is empty, and shows up next to your score once saved */}
            <label className="glass-chip flex w-full min-w-0 items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 focus-within:border-accent-soft">
              <PlayerAvatar
                name={clean}
                size={32}
                interactive={false}
                state={
                  !clean ? 'sleeping' : state === 'saving' ? 'working' : 'default'
                }
              />
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && save()}
                placeholder={g.namePh}
                maxLength={24}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-muted"
              />
            </label>
            <button
              onClick={save}
              disabled={!name.trim() || state === 'saving'}
              className="btn-primary shrink-0 px-5"
            >
              {state === 'saving' ? g.saving : g.save}
            </button>
          </div>
        ) : (
          state === 'local' && (
            <p className="mt-4 text-center text-xs text-ink-muted">
              {g.savedLocal}
            </p>
          )
        )}

        {(top === null || top.length > 0) && (
          <div className="mt-6">
            <p className="text-xs tracking-widest text-ink-muted uppercase">
              {g.board}
            </p>
            {top === null ? (
              <LeaderSkeleton rows={5} className="mt-2" />
            ) : (
              <ol className="mt-2 flex flex-col gap-1.5">
                {top.slice(0, 10).map((e, n) => (
                  <LeaderRow
                    key={`${e.name}-${n}`}
                    entry={e}
                    rank={n + 1}
                    me={saved ? clean : null}
                    celebrate={celebrate && saved && e.name === clean}
                  />
                ))}
              </ol>
            )}
          </div>
        )}

        <div className="mt-7 flex items-center justify-center gap-3">
          <button onClick={onClose} className="btn-ghost">
            {g.close}
          </button>
          <a href="/scoring" className="btn-ghost">
            {g.seeTop}
          </a>
          <button onClick={onAgain} className="btn-primary px-7">
            {g.again}
          </button>
        </div>
      </div>
    </div>
  )
}
