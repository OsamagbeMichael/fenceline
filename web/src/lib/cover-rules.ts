/** The rules of night cover. Pure functions, safe in the browser. */
export type AlarmKind = 'alert' | 'awake' | 'camera' | 'nobody' | 'still' | 'away' | 'patrol'
export type Called = 'commander' | 'commissioner'
export type CoverSettings = { commanderAfter: number; commissionerAfter: number; checkEvery: number | null; nightFrom: string | null; nightTo: string | null; patrolEvery: number | null }

export const LOUDER = 30 // seconds until the guard's alarm gets louder
export const BLIND = 20 // seconds without a picture before a camera counts as down
export const LATE = 10 * 60 // seconds a guard may be late for a shift

/** Who should have been called by now. */
export function calledBy(age: number, s: Pick<CoverSettings, 'commanderAfter' | 'commissionerAfter'>): Called[] {
  return [...(age >= s.commanderAfter ? ['commander' as const] : []), ...(age >= s.commissionerAfter ? ['commissioner' as const] : [])]
}

const DAY = 86_400_000
const WAT = 3_600_000 // Nigeria is one hour ahead of UTC all year
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** When the current night began, or null if it isn't night. "22:00" to "06:00" runs past midnight. */
export function nightStart(now: Date, from: string | null, to: string | null): Date | null {
  if (!from || !to) return null
  const local = now.getTime() + WAT
  const midnight = Math.floor(local / DAY) * DAY
  const [start, end] = [minutes(from) * 60_000, minutes(to) * 60_000]
  // Try the night that began today, then the one that began yesterday and may still be running.
  for (const day of [midnight, midnight - DAY]) {
    const [begins, stops] = [day + start, day + end + (end <= start ? DAY : 0)]
    if (local >= begins && local < stops) return new Date(begins - WAT)
  }
  return null
}

export const lasted = (seconds: number) =>
  seconds < 60 ? `${Math.round(seconds)} seconds` : seconds < 3600 ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s` : `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`
