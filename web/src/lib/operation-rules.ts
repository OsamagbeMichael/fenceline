import type { Agency } from './types'

export type Stage = 'Planned' | 'Standby' | 'Active' | 'Ended'
export type Plan = { name: string; goal: string; area: string; lead: Agency; agencies: Agency[]; startsAt: string | null }

/** Forward only, one step at a time. Any open operation can end. */
export const NEXT_STAGE: Record<Stage, { to: Stage; button: string } | null> = {
  Planned: { to: 'Standby', button: 'Put on standby' },
  Standby: { to: 'Active', button: 'Start operation' },
  Active: null,
  Ended: null,
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** Why it can't make this move, or null when it can. */
export function blocked(stage: Stage, to: Stage, agencies: { agency: Agency; agreedBy: string | null }[]): string | null {
  if (stage === 'Ended') return 'It has already ended.'
  if (to === 'Ended') return null
  if (NEXT_STAGE[stage]?.to !== to) return `It can’t go from ${stage} to ${to}.`
  const waiting = agencies.filter((a) => !a.agreedBy).map((a) => a.agency)
  if (to === 'Active' && waiting.length) return `It can start when ${list(waiting)} ${waiting.length === 1 ? 'agrees' : 'agree'}.`
  return null
}

const time = (iso: string | null) => (iso ? Date.parse(iso) : null)
/** Did the thing they agreed to change? A new name doesn't count. */
export const asksAgain = (old: Plan, next: Plan) =>
  old.goal !== next.goal || old.area !== next.area || old.lead !== next.lead || time(old.startsAt) !== time(next.startsAt)
