import { STATE_NAMES } from './state-names'
import type { Channel, Incident, LogEntry } from './types'
import { KIND_TEXT } from './workflow'

/** Plain words for things that appear on several pages, so they always read the same. */
export const incidentTitle = (i: Pick<Incident, 'kind' | 'label'>) =>
  i.label ? `${i.label[0].toUpperCase()}${i.label.slice(1)} in the zone` : KIND_TEXT[i.kind]

export const placeText = (i: Pick<Incident, 'camera' | 'lga' | 'state'>) =>
  i.camera ?? ([i.lga, i.state && STATE_NAMES[i.state]].filter(Boolean).join(', ') || 'Place not set')

const DID: Record<string, string> = {
  confirmed: 'checked the alert and confirmed it', opened: 'opened it', acknowledged: 'acknowledged it',
  arrived: 'reported arrival', 'promoted report': 'turned a public report into this incident',
  'added report': 'added another public report to this incident',
  'support agreed': 'recorded that support was agreed',
}
export function logText({ action, detail }: Pick<LogEntry, 'action' | 'detail'>): string {
  if (action === 'dispatched') return `sent ${detail ?? 'a unit'}`
  if (action === 'planned the operation') return `${action} and ${detail}`
  if (action === 'asked to join') return `asked ${detail} to join`
  if (action === 'renamed the operation') return `${action} ${detail}`
  if (action === 'recorded a yes') return `recorded a yes from ${detail}`
  if (action === 'added' || action === 'took out') return `${action} ${detail}`
  if (action === 'closed') return `closed it: ${detail}`
  if (action === 'asked for support') return `asked ${detail} for support`
  if (action === 'saw vehicle') return `recorded ${detail}`
  if (action === 'arrived' && detail) return 'reported arrival (practice unit)'
  return DID[action] ?? [action, detail].filter(Boolean).join(': ')
}

export const CHANNEL_TEXT: Record<Channel, string> = { web: 'web form', phone: 'phone menu', sms: 'SMS', whatsapp: 'WhatsApp' }
export const GUESSED_TEXT = 'Nobody gave an exact place. This mark is approximate.'
export const TIP_TEXT = { danger: 'Someone is in danger now', ...KIND_TEXT }
