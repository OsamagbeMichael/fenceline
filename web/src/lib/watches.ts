import 'server-only'
import { sql } from './db'
import type { LatLng } from './geo'
import { listIncidents } from './incidents'
import { placeOf, STATES } from './places'
import type { Incident } from './types'
import { inWatch, legOf, type Watch } from './watch'

export const MOST = 10 // watches for each person

export type Watched = Watch & { open: Incident[]; fresh: number }
export type Leg = { from: string; to: string; open: number; past: number; deaths: number }

export async function myWatches(userId: number): Promise<Watched[]> {
  const [rows, incidents] = await Promise.all([
    sql<(Watch & { seenId: number })[]>`
      SELECT id, name, kinds, state, lga, points, km, seen_id AS "seenId" FROM watches WHERE user_id = ${userId} ORDER BY id`,
    listIncidents({ openOnly: true, limit: 500 }),
  ])
  return rows.map(({ seenId, ...w }) => {
    const open = incidents.filter((i) => inWatch(i, w))
    return { ...w, open, fresh: open.filter((i) => i.id > seenId).length }
  })
}

/** What happened there in the last year of the real record, split by leg for a route. */
export async function pastYear(w: Watched): Promise<{ until: string; legs: Leg[] } | null> {
  const [{ until }] = await sql<{ until: string | null }[]>`SELECT to_char(max(happened_on), 'YYYY-MM-DD') AS until FROM events`
  if (!until) return null
  const margin = (w.km ?? 0) / 100 // about 111 km in a degree, so this box is always a little too big
  const lats = w.points?.map((p) => p.lat) ?? [], lngs = w.points?.map((p) => p.lng) ?? []
  const events = await sql<{ lat: number; lng: number; deaths: number }[]>`
    SELECT lat, lng, deaths FROM events WHERE happened_on > ${until}::date - interval '1 year'
    ${w.points
      ? sql`AND exact AND lat BETWEEN ${Math.min(...lats) - margin} AND ${Math.max(...lats) + margin}
                AND lng BETWEEN ${Math.min(...lngs) - margin} AND ${Math.max(...lngs) + margin}`
      : sql`AND state = ${w.state} ${w.lga ? sql`AND lga = ${w.lga}` : sql``}`}`
  const leg = (at: LatLng) => (w.points ? legOf(at, w.points, w.km!) : 0)
  const names = w.points?.map(nameOf) ?? [w.name]
  const legs: Leg[] = Array.from({ length: Math.max(1, names.length - 1) }, (_, i) => ({ from: names[i], to: names[i + 1] ?? '', open: 0, past: 0, deaths: 0 }))
  for (const e of events) {
    const on = leg(e)
    if (on !== null) { legs[on].past++; legs[on].deaths += e.deaths }
  }
  for (const i of w.open) {
    const on = i.lat === null ? 0 : leg({ lat: i.lat, lng: i.lng! })
    if (on !== null) legs[on].open++
  }
  return { until, legs }
}

function nameOf(at: LatLng): string {
  const { state, lga } = placeOf(at)
  return lga ?? STATES().find((s) => s.code === state)?.name ?? `${at.lat.toFixed(2)}, ${at.lng.toFixed(2)}`
}

export async function addWatch(w: Omit<Watch, 'id'>, userId: number): Promise<number | null> {
  return sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE` // so two quick saves can't both be the tenth
    const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM watches WHERE user_id = ${userId}`
    if (n >= MOST) return null
    // It starts from now: what is already open is listed, but only later incidents raise an alert.
    const [row] = await tx<{ id: number }[]>`
      INSERT INTO watches (user_id, name, kinds, state, lga, points, km, seen_id)
      VALUES (${userId}, ${w.name}, ${w.kinds}, ${w.state}, ${w.lga}, ${w.points ? tx.json(w.points) : null}, ${w.km},
              (SELECT coalesce(max(id), 0) FROM incidents))
      RETURNING id`
    return row.id
  })
}
export const removeWatch = (id: number, userId: number) => sql`DELETE FROM watches WHERE id = ${id} AND user_id = ${userId}`
/** `upTo` is the newest incident the page really showed, so one that lands a moment later still raises an alert. */
export const seenWatch = (id: number, upTo: number, userId: number) => sql`
  UPDATE watches SET seen_id = greatest(seen_id, ${upTo}) WHERE id = ${id} AND user_id = ${userId}`
