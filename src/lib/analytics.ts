// Visits and game events are counted by the lab's tracker, with no cookies:
// https://github.com/JoaquinCicetti/portfolio, ADR-0025.
const TRACKER = 'https://joaquincicetti.com.ar/analytics.js'

type EventName = 'game-start' | 'game-finish' | 'score-saved'

/** The tracker only counts visits on the production host. */
export function loadAnalytics(): void {
  const script = document.createElement('script')
  script.type = 'module'
  script.src = TRACKER
  document.head.append(script)
}

/** Hands an event to the tracker. Nothing happens on a page without it. */
export function reportEvent(
  name: EventName,
  data?: Record<string, number>,
): void {
  window.dispatchEvent(new CustomEvent('analytics', { detail: { name, data } }))
}
