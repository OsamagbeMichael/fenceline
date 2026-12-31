/** The rules for watching a guard. Pure functions, safe in the browser. Times are milliseconds. */
export type Span = { from: number; to: number }
export type StopResult = 'done' | 'quick' | 'skipped' | 'unseen'
export type StopCheck = { name: string; result: StopResult }

export const FRESH = 15_000 // the camera saw it this recently: it counts as now

/** Is the guard asleep, or gone? `since` is the last moment we knew they were fine: a shift, a break or an answer. */
export function postTrouble(p: { now: number; since: number; seenAt: number | null; movedAt: number | null; stillAfter: number; awayAfter: number }): 'still' | 'away' | null {
  const here = p.seenAt !== null && p.now - p.seenAt < FRESH
  if (here) return p.now - Math.max(p.movedAt ?? 0, p.since) >= p.stillAfter * 1000 ? 'still' : null
  return p.now - Math.max(p.seenAt ?? 0, p.since) >= p.awayAfter * 1000 ? 'away' : null
}

const overlap = (a: Span, b: Span) => Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from))
/** Milliseconds of `spans` that fall inside `windows`. */
export const inside = (spans: Span[], windows: Span[]) =>
  spans.reduce((sum, s) => sum + windows.reduce((n, w) => n + overlap(s, w), 0), 0)

/** A window with the breaks cut out. */
export function without(window: Span, breaks: Span[]): Span[] {
  return breaks.reduce<Span[]>((left, b) => left.flatMap((w) =>
    overlap(w, b) === 0 ? [w] : [{ from: w.from, to: b.from }, { from: b.to, to: w.to }].filter((x) => x.to > x.from)), [window])
}

/** Did somebody stay long enough at one stop? If the camera was blind for part of the round, we can't blame the guard. */
export function checkStop(window: Span, visits: Span[], looks: Span[], staySeconds: number): StopResult {
  const longest = Math.max(0, ...visits.map((v) => overlap(v, window)))
  if (longest >= staySeconds * 1000) return 'done'
  if (inside(looks, [window]) < 0.9 * (window.to - window.from)) return 'unseen'
  return longest > 0 ? 'quick' : 'skipped'
}

/** "Not seen at the gate. Too quick at the car park." */
export function patrolText(stops: StopCheck[]): string {
  const names = (r: StopResult) => stops.filter((s) => s.result === r).map((s) => s.name).join(', ')
  return [['skipped', 'Nobody came to'], ['quick', 'Too quick at'], ['unseen', 'The camera couldn’t see']]
    .filter(([r]) => names(r as StopResult)).map(([r, words]) => `${words}: ${names(r as StopResult)}.`).join(' ')
}
