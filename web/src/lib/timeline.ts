import type { Incident, LogEntry, Status } from './types'

/** How long each step took, read from the log. */
export const STEPS: { key: 'seen' | Status; label: string }[] = [
  { key: 'seen', label: 'Seen' },
  { key: 'sent', label: 'Checked' },
  { key: 'acknowledged', label: 'Acknowledged' },
  { key: 'dispatched', label: 'Unit sent' },
  { key: 'arrived', label: 'On site' },
  { key: 'closed', label: 'Closed' },
]

export function stepTimes(incident: Pick<Incident, 'seenAt' | 'createdAt'>, log: LogEntry[]): (number | null)[] {
  const at = (action: string) => {
    const entry = log.find((l) => l.action === action)
    return entry ? Date.parse(entry.at) : null
  }
  const start = Date.parse(incident.seenAt ?? incident.createdAt)
  return STEPS.map(({ key }) => {
    const time = key === 'seen' ? start : key === 'sent' ? Date.parse(incident.createdAt) : at(key)
    return time === null ? null : Math.max(0, Math.round((time - start) / 1000))
  })
}

/** 75 becomes "1:15". */
export function minutes(seconds: number): string {
  if (seconds >= 3600) return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
