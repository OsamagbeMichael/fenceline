import { z } from 'zod'
import { answer, BadSetting, settings } from '@/lib/api-key'
import { type Filter, listEvents, readFilter } from '@/lib/history'
import { CREDIT } from '@/lib/history-text'

const FILTERS = ['state', 'lga', 'kind', 'group', 'from', 'to'] as const
/** A place in the list: the day and id of the last event you were given. */
function readBefore(text: string) {
  const [day, id, more] = text.split('_')
  if (more !== undefined || !z.iso.date().safeParse(day).success || !/^\d{1,9}$/.test(id ?? '')) throw new BadSetting('before must look like 2024-03-05_12345.')
  return { day, id: Number(id) }
}
const named = (side: string) => (side === 'XXX475' ? null : side)

/** Newest first. `before` takes the last event you were given, as day_id, and answers with the next page. */
export const GET = (request: Request) => answer(request, 'events', CREDIT, async (params, limit) => {
  const p = settings(params, [...FILTERS, 'before'])
  const filter: Filter = readFilter(p)
  const wrong = FILTERS.find((k) => p[k] && !filter[k])
  if (wrong) throw new BadSetting(wrong === 'lga' ? 'lga must be an area in the state you send with it.' : `${wrong} isn’t one we know.`)
  const events = await listEvents(filter, limit, p.before ? readBefore(p.before) : undefined)
  // A side is null when nobody could say who it was.
  return events.map((e) => ({
    id: e.id, day: e.day, ended: e.ended, kind: e.kind, side_a: named(e.sideA), side_b: named(e.sideB), state: e.state, lga: e.lga, place: e.place,
    lat: e.lat, lng: e.lng, exact: e.exact, deaths_low: e.deathsLow, deaths: e.deaths, deaths_high: e.deathsHigh,
    source: e.source, source_count: e.sourceCount, provisional: e.provisional, unchecked: e.unchecked,
  }))
})
