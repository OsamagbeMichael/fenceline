/** Words for the real record. Safe to use in the browser. */
export type EventKind = 'state' | 'groups' | 'civilians'
export const EVENT_KIND_TEXT: Record<EventKind, string> = {
  civilians: 'Attack on civilians', state: 'Fighting with government forces', groups: 'Fighting between groups',
}
export const EVENT_KINDS = Object.keys(EVENT_KIND_TEXT) as EventKind[]

export type PastEvent = {
  id: number; day: string; ended: string; kind: EventKind; sideA: string; sideB: string
  state: string | null; lga: string | null; place: string | null; lat: number; lng: number; exact: boolean
  deathsLow: number; deaths: number; deathsHigh: number; source: string | null; sourceCount: number; provisional: boolean; unchecked: boolean
}

/** The record uses formal names. These are the ones people know. */
export const COMMON_NAMES: Record<string, string> = {
  'Government of Nigeria': 'Government forces',
  JAS: 'Boko Haram', IS: 'Islamic State', XXX475: 'Not identified',
  'Farmers (Nigeria)': 'Farmers', 'Herders (Nigeria)': 'Herders', 'Christians (Nigeria)': 'Christians', 'Muslims (Nigeria)': 'Muslims',
}
const known = (side: string) => COMMON_NAMES[side] ?? side
const UNKNOWN = 'XXX475'
export function eventText({ kind, sideA, sideB }: Pick<PastEvent, 'kind' | 'sideA' | 'sideB'>): string {
  if (sideA === UNKNOWN) return kind === 'civilians' ? 'Attack on civilians, attackers not identified' : 'Violence, groups not identified'
  if (kind === 'civilians') return `${known(sideA)} attacked civilians`
  return `${known(sideA)} against ${sideB === UNKNOWN ? 'a group not identified' : known(sideB)}`
}

export const CREDIT = 'Uppsala Conflict Data Program, UCDP GED 26.1 and UCDP Candidate 26.0, CC BY 4.0'
export const number = (n: number) => n.toLocaleString('en-GB')
export const died = (n: number) => `${number(n)} ${n === 1 ? 'person' : 'people'} died`
