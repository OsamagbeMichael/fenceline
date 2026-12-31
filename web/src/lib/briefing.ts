import { STATUS_TEXT } from './workflow'
import type { Incident } from './types'

/** Written from counted records by fixed rules, so it can't invent anything. */
export type Picture = {
  incidents: Pick<Incident, 'id' | 'reference' | 'status' | 'priority' | 'createdAt' | 'state'>[]
  alerts: number
  tips: number
  freeUnits: number
}
export type Next = { text: string; href: string } | null

const many = (n: number, one: string, more = `${one}s`) => `${n === 0 ? 'No' : n} ${n === 1 ? one : more}`
const ORDER = { high: 0, medium: 1, low: 2 }

export function briefing({ incidents, alerts, tips, freeUnits }: Picture): { text: string; next: Next } {
  const open = incidents.filter((i) => i.status !== 'closed')
  const states = new Set(open.map((i) => i.state).filter(Boolean)).size
  const high = open.filter((i) => i.priority === 'high').length
  const parts = [
    `${many(open.length, 'open incident')}${states > 1 ? ` across ${states} states` : ''}${high ? `, ${high} high priority` : ''}.`,
    `${many(freeUnits, 'unit')} free.`,
  ]
  if (alerts) parts.push(`${many(alerts, 'camera alert')} to check.`)
  if (tips) parts.push(`${many(tips, 'public report')} to check.`)

  // The most serious new incident first, then the one that has waited longest.
  const [first] = open
    .filter((i) => i.status === 'sent' || i.status === 'acknowledged')
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority] || a.createdAt.localeCompare(b.createdAt))
  const next = first
    ? { text: `${first.reference} is ${STATUS_TEXT[first.status].toLowerCase()}. ${first.status === 'sent' ? 'Acknowledge it' : 'Send a unit'}`, href: `/command?incident=${first.id}` }
    : null
  return { text: parts.join(' '), next }
}
