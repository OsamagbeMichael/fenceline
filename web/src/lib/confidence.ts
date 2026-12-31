import type { Incident } from './types'

/**
 * How sure we are that an incident is real, and why. Fixed rules, so anyone can check the answer.
 * The same person reporting twice must not make it look twice as certain, so we count phones, not reports.
 */
export type Level = 'confirmed' | 'likely' | 'unconfirmed' | 'false'
export const LEVEL_TEXT: Record<Level, string> = {
  confirmed: 'Confirmed', likely: 'Likely', unconfirmed: 'Not confirmed', false: 'False alarm',
}
/** `phones`: different phones that reported it. `unsigned`: web reports, which could all be one person. */
export type Evidence = Pick<Incident, 'source' | 'outcome' | 'phones' | 'unsigned'>

export function confidence({ source, outcome, phones, unsigned }: Evidence): { level: Level; why: string } {
  // What an officer found on site settles it.
  if (outcome === 'False report') return { level: 'false', why: 'An officer went and found it wasn’t true.' }
  if (outcome === 'Authorised person') return { level: 'false', why: 'The person was allowed to be there.' }
  if (outcome === 'Nobody found') return { level: 'unconfirmed', why: 'An officer went and found nobody.' }
  if (outcome) return { level: 'confirmed', why: 'An officer dealt with it on site.' }

  if (source === 'camera') return { level: 'confirmed', why: 'An operator checked the camera picture.' }
  if (phones >= 2) return { level: 'likely', why: `${phones} different phones reported it.` }
  if (source !== 'tip') return { level: 'likely', why: phones + unsigned ? 'Staff and the public both reported it.' : 'Staff reported it.' }
  const reports = phones + unsigned
  return { level: 'unconfirmed', why: reports > 1 ? `${reports} reports, but they could be from one person.` : 'Only one person has reported it.' }
}
