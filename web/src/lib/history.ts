import 'server-only'
import { z } from 'zod'
import { sql } from './db'
import { COMMON_NAMES, EVENT_KINDS, type EventKind, type PastEvent } from './history-text'
import { isState, lgas } from './places'

/** Real past events. Read only: the website never writes to this table. */
const date = z.iso.date()
const blank = (v: unknown) => (v === '' ? undefined : v)
const filter = z.object({
  state: z.preprocess(blank, z.string().refine(isState).optional().catch(undefined)),
  lga: z.preprocess(blank, z.string().max(60).optional().catch(undefined)),
  kind: z.preprocess(blank, z.enum(EVENT_KINDS as [EventKind, ...EventKind[]]).optional().catch(undefined)),
  group: z.preprocess(blank, z.string().max(80).optional().catch(undefined)),
  from: z.preprocess(blank, date.optional().catch(undefined)),
  to: z.preprocess(blank, date.optional().catch(undefined)),
})
export type Filter = z.infer<typeof filter>
/** Anything in the address that makes no sense is left out, never an error page. */
export function readFilter(params: Record<string, unknown>): Filter {
  const f = filter.parse(params)
  if (f.lga && !(f.state && lgas(f.state).includes(f.lga))) delete f.lga
  return f
}

const formal = (group: string) => Object.entries(COMMON_NAMES).find(([, name]) => name.toLowerCase() === group.toLowerCase())?.[0] ?? group
const where = (f: Filter) => sql`WHERE true
  ${f.state ? sql`AND state = ${f.state}` : sql``}
  ${f.lga ? sql`AND lga = ${f.lga}` : sql``}
  ${f.kind ? sql`AND kind = ${f.kind}` : sql``}
  ${f.group ? sql`AND (lower(side_a) = lower(${formal(f.group)}) OR lower(side_b) = lower(${formal(f.group)}))` : sql``}
  ${f.from ? sql`AND ended_on >= ${f.from}::date` : sql``}
  ${f.to ? sql`AND happened_on <= ${f.to}::date` : sql``}`

export async function span(): Promise<{ first: string; last: string; total: number } | null> {
  const [row] = await sql<{ first: string | null; last: string; total: number }[]>`
    SELECT to_char(min(happened_on), 'YYYY-MM-DD') AS first, to_char(max(happened_on), 'YYYY-MM-DD') AS last, count(*)::int AS total FROM events`
  return row.first ? { ...row, first: row.first } : null
}

/** Groups named often enough to be worth choosing. */
export const groupNames = async () => (await sql<{ name: string }[]>`
  SELECT name FROM (SELECT unnest(ARRAY[side_a, side_b]) AS name FROM events) s
  WHERE name NOT IN ('Civilians', 'XXX475') GROUP BY 1 HAVING count(*) >= 20 ORDER BY count(*) DESC`).map((g) => COMMON_NAMES[g.name] ?? g.name)

export type Total = { events: number; low: number; deaths: number; high: number; drafts: number; unchecked: number }
export type Row = { name: string; events: number; deaths: number; draft?: boolean }
export async function overview(f: Filter, byMonth: boolean) {
  const [[total], time, places, [{ unplaced }]] = await Promise.all([
    sql<Total[]>`SELECT count(*)::int AS events, coalesce(sum(deaths_low), 0)::int AS low, coalesce(sum(deaths), 0)::int AS deaths,
                        coalesce(sum(deaths_high), 0)::int AS high,
                        count(*) FILTER (WHERE provisional)::int AS drafts, count(*) FILTER (WHERE unchecked)::int AS unchecked FROM events ${where(f)}`,
    sql<Row[]>`SELECT to_char(happened_on, ${byMonth ? 'YYYY-MM' : 'YYYY'}) AS name, count(*)::int AS events, sum(deaths)::int AS deaths, bool_or(provisional) AS draft
               FROM events ${where(f)} GROUP BY 1 ORDER BY 1`,
    f.state
      ? sql<Row[]>`SELECT lga AS name, count(*)::int AS events, sum(deaths)::int AS deaths FROM events ${where(f)} AND lga IS NOT NULL GROUP BY 1 ORDER BY 3 DESC, 1 LIMIT 10`
      : sql<Row[]>`SELECT state AS name, count(*)::int AS events, sum(deaths)::int AS deaths FROM events ${where(f)} AND state IS NOT NULL GROUP BY 1 ORDER BY 3 DESC, 1 LIMIT 10`,
    sql<{ unplaced: number }[]>`SELECT count(*)::int AS unplaced FROM events ${where(f)} AND NOT exact`,
  ])
  return { total, time: [...time], places: [...places], unplaced }
}

export const listEvents = (f: Filter, limit: number, before?: { day: string; id: number }) => sql<PastEvent[]>`
  SELECT id, to_char(happened_on, 'YYYY-MM-DD') AS day, to_char(ended_on, 'YYYY-MM-DD') AS ended, kind, side_a AS "sideA", side_b AS "sideB",
         state, lga, place, lat, lng, exact, deaths_low AS "deathsLow", deaths, deaths_high AS "deathsHigh", source, source_count AS "sourceCount", provisional, unchecked
  FROM events ${where(f)} ${before ? sql`AND (happened_on, id) < (${before.day}::date, ${before.id})` : sql``}
  ORDER BY happened_on DESC, id DESC LIMIT ${limit}`

/** Only what the map draws, to keep it light: thousands of dots go in one request. */
export const dots = (f: Filter) => sql<{ lat: number; lng: number; deaths: number }[]>`
  SELECT lat, lng, sum(deaths)::int AS deaths FROM events ${where(f)} AND exact GROUP BY 1, 2 ORDER BY 3 DESC`
