import type { Action } from './permissions'
import type { Kind, Priority, Status } from './types'

/** The only moves an incident can make, in order. Nothing can be skipped or undone. */
export const NEXT: Record<Status, { to: Status; button: string; needs: Action } | null> = {
  sent: { to: 'acknowledged', button: 'Acknowledge', needs: 'acknowledge' },
  acknowledged: { to: 'dispatched', button: 'Send unit', needs: 'dispatch' },
  dispatched: { to: 'arrived', button: 'Report arrival', needs: 'arrive' },
  arrived: { to: 'closed', button: 'Close incident', needs: 'close' },
  closed: null,
}

export const STATUS_TEXT: Record<Status, string> = {
  sent: 'New',
  acknowledged: 'Acknowledged',
  dispatched: 'Unit on the way',
  arrived: 'Unit on site',
  closed: 'Closed',
}

export const KIND_TEXT: Record<Kind, string> = {
  intrusion: 'Intrusion', kidnapping: 'Kidnapping', banditry: 'Banditry', robbery: 'Armed robbery',
  farm: 'Farm conflict', road: 'Road incident', gang: 'Gang activity', vehicle: 'Wanted vehicle', other: 'Other',
}
export const KINDS = Object.keys(KIND_TEXT) as Kind[]
export const PRIORITY_TEXT: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' }
export const PRIORITIES = Object.keys(PRIORITY_TEXT) as Priority[]
export const AGENCIES = ['Police', 'Civil Defence', 'Community Watch', 'Emergency'] as const

export const OUTCOMES = [
  'Resolved on site', 'Suspect detained', 'Handed to police', 'Nobody found', 'Authorised person', 'False report',
] as const

export function canMove(from: Status, to: Status): boolean {
  return NEXT[from]?.to === to
}
