import type { Role } from './types'

/** The one list of who may do what. The server checks it, and the Records page shows it, so they can't disagree. */
export const ACTIONS = {
  watch: 'Watch live cameras',
  review: 'Confirm or dismiss an alert',
  cover: 'Run night cover',
  zone: 'Change a zone or place a camera',
  pin: 'Add an incident on the map',
  tips: 'Check public reports',
  acknowledge: 'Acknowledge an incident',
  dispatch: 'Send a unit or a drone',
  arrive: 'Report arrival',
  close: 'Close an incident',
  vehicles: 'Record a vehicle sighting',
  handover: 'Approve or accept a handover',
  support: 'Ask another agency for support',
  operate: 'Plan and run a joint operation',
  clear: 'Clear practice incidents',
  view: 'See maps, history, patterns and records',
  keys: 'Connect another system',
} as const
export type Action = keyof typeof ACTIONS

const ALL = Object.keys(ACTIONS) as Action[]
const ALLOWED: Record<Role, Action[]> = {
  commissioner: ALL,
  commander: ALL,
  operator: ['watch', 'review', 'zone', 'pin', 'tips', 'vehicles', 'view'],
  officer: ['arrive', 'close'],
  analyst: ['pin', 'tips', 'view'],
}
export const ROLE_NAMES: Record<Role, string> = {
  commissioner: 'Commissioner', commander: 'Commander', operator: 'Operator', officer: 'Officer', analyst: 'Analyst',
}
export const ROLES = Object.keys(ROLE_NAMES) as Role[]

export const can = (role: Role, action: Action) => ALLOWED[role].includes(action)
