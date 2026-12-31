import 'server-only'
import { sql } from './db'
import { ENOUGH } from './outlook'
import type { Kind } from './types'

/** Counts over the last 28 days, in Nigerian time. About places and hours, never about people. */
export async function patterns(state: string | null) {
  const which = sql`FROM (
    SELECT kind, state, lga, created_at AT TIME ZONE 'Africa/Lagos' AS t FROM incidents
    WHERE (alert_id IS NULL OR alert_id NOT IN (SELECT id FROM alerts WHERE camera_id = 'exercise')) -- 3D runs would swamp it
      AND NOT feed AND created_at > now() - interval '28 days' AND created_at <= now() ${state ? sql`AND state = ${state}` : sql``}
  ) i`
  const [places, grid, kinds, days, areas] = await Promise.all([
    state
      ? sql<{ name: string; state: string; n: number }[]>`SELECT coalesce(lga, 'Area not given') AS name, state, count(*)::int AS n ${which} GROUP BY 1, 2 ORDER BY n DESC, 1 LIMIT 8`
      : sql<{ name: string; state: string; n: number }[]>`SELECT state AS name, state, count(*)::int AS n ${which} WHERE state IS NOT NULL GROUP BY 1, 2 ORDER BY n DESC, 1 LIMIT 8`,
    sql<{ day: number; block: number; n: number }[]>`SELECT extract(isodow FROM t)::int - 1 AS day, floor(extract(hour FROM t) / 3)::int AS block, count(*)::int AS n ${which} GROUP BY 1, 2`,
    sql<{ kind: Kind; n: number }[]>`SELECT kind, count(*)::int AS n ${which} GROUP BY 1 ORDER BY n DESC`,
    sql<{ ago: number; n: number }[]>`SELECT ((now() AT TIME ZONE 'Africa/Lagos')::date - t::date)::int AS ago, count(*)::int AS n ${which} GROUP BY 1`,
    sql<{ name: string; state: string; n: number }[]>`SELECT lga AS name, state, count(*)::int AS n ${which} WHERE lga IS NOT NULL GROUP BY 1, 2 HAVING count(*) >= ${ENOUGH} ORDER BY n DESC, 1 LIMIT 6`,
  ])
  const [{ today }] = await sql<{ today: string }[]>`SELECT now() AS today`
  const daily = Array.from({ length: 28 }, (_, i) => days.find((d) => d.ago === 27 - i)?.n ?? 0) // oldest first
  return { areas: [...areas], places: [...places], grid: [...grid], kinds: [...kinds], today: Date.parse(today), daily, total: daily.reduce((a, b) => a + b, 0) }
}
