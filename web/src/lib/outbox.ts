import type { Incident, Status } from './types'
import { canMove } from './workflow'

/**
 * What an officer taps with no signal is kept on the phone and sent later, in order.
 * Each tap has its own key, so sending it twice (a reply got lost, say) counts once.
 */
export type Tap = { key: string; id: number; to: 'arrived' | 'closed'; outcome?: string; doneAt: string }

/** The incident as the officer left it, including taps the server hasn't heard about yet. */
export function withTaps(incident: Incident, taps: Tap[]): Incident {
  return taps.filter((t) => t.id === incident.id).reduce<Incident>(
    (i, t) => (canMove(i.status, t.to) ? { ...i, status: t.to as Status, outcome: t.outcome ?? i.outcome } : i), incident)
}

/** Sends taps one by one. Stops at the first that can't get through, and gives back the ones the server has dealt with. */
export async function flush(taps: Tap[], send: (tap: Tap) => Promise<'done' | 'refused' | 'no signal'>) {
  const refused: Tap[] = []
  for (let i = 0; i < taps.length; i++) {
    const result = await send(taps[i])
    if (result === 'no signal') return { settled: taps.slice(0, i), refused }
    if (result === 'refused') refused.push(taps[i])
  }
  return { settled: taps, refused }
}

type Shelf = Pick<Storage, 'getItem' | 'setItem'>

/**
 * The saved taps on this phone. Two tabs can be open at once, so every change reads the phone's copy first
 * and only adds or removes its own taps. Writing back a remembered list would wipe what the other tab saved.
 */
export function openOutbox(shelf: Shelf, name: string) {
  let spare: Tap[] = [] // used only when the phone's storage is full or switched off
  const read = (): Tap[] => {
    try {
      const saved = JSON.parse(shelf.getItem(name) ?? '[]') as Tap[]
      return [...saved, ...spare.filter((t) => !saved.some((s) => s.key === t.key))]
    } catch {
      return spare
    }
  }
  const write = (taps: Tap[]) => {
    try {
      shelf.setItem(name, JSON.stringify(taps))
      spare = []
    } catch {
      spare = taps
    }
  }
  return {
    read,
    add: (tap: Tap) => write([...read(), tap]),
    remove: (taps: Tap[]) => {
      const gone = new Set(taps.map((t) => t.key))
      if (gone.size) write(read().filter((t) => !gone.has(t.key)))
    },
  }
}
