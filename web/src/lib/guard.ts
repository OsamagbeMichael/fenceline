import 'server-only'
import type { PendingQuery, Row, TransactionSql } from 'postgres'
import { sql } from './db'
import { checkStop, inside, postTrouble, type Span, type StopCheck, without } from './guard-rules'
import { log } from './incidents'
import type { Point } from './types'

/** Posts and patrols. The camera service writes when it could see a place and when somebody was there. This reads it. */
export type Place = {
  id: number; cameraId: string; camera: string; kind: 'post' | 'stop'; name: string; zone: Point[]
  stillAfter: number | null; awayAfter: number | null; stay: number | null
}
export const listPlaces = () => sql<Place[]>`
  SELECT p.id, p.camera_id AS "cameraId", c.name AS camera, p.kind, p.name, p.zone, p.still_after AS "stillAfter", p.away_after AS "awayAfter", p.stay
  FROM places p JOIN cameras c ON c.id = p.camera_id WHERE p.removed_at IS NULL ORDER BY p.kind, p.id`

export async function savePlace(id: number | null, p: Omit<Place, 'id' | 'camera'>, userId: number) {
  await sql.begin(async (tx) => {
    const row = { name: p.name, zone: tx.json(p.zone), still_after: p.stillAfter, away_after: p.awayAfter, stay: p.stay }
    if (id) await tx`UPDATE places SET ${tx(row)} WHERE id = ${id} AND kind = ${p.kind} AND removed_at IS NULL`
    else await tx`INSERT INTO places ${tx({ ...row, camera_id: p.cameraId, kind: p.kind })}`
    await log(tx, userId, id ? 'changed a guard place' : 'added a guard place', { detail: p.name })
  })
}
export async function removePlace(id: number, userId: number) {
  await sql.begin(async (tx) => {
    const [p] = await tx<{ name: string }[]>`UPDATE places SET removed_at = now(), picture = NULL WHERE id = ${id} AND removed_at IS NULL RETURNING name`
    if (!p) return
    await tx`UPDATE shifts SET place_id = NULL WHERE place_id = ${id} AND ended_at IS NULL`
    await tx`UPDATE alarms SET ended_at = now() WHERE place_id = ${id} AND ended_at IS NULL`
    await log(tx, userId, 'removed a guard place', { detail: p.name })
  })
}

const ms = (d: Date | null) => (d ? new Date(d).getTime() : null)

/** Called every 5 seconds. Is each guard at their post, and moving? */
export async function watchPosts(tx: TransactionSql) {
  // Moving again, or coming back, ends the alarm by itself. The report still shows it.
  await tx`
    UPDATE alarms m SET ended_at = now() WHERE m.ended_at IS NULL AND m.kind IN ('still', 'away') AND EXISTS (
      SELECT 1 FROM visits v WHERE v.place_id = m.place_id
        AND CASE m.kind WHEN 'still' THEN v.moved_at ELSE v.until_at END > m.started_at)`
  const posts = await tx<{ shiftId: number; placeId: number; stillAfter: number; awayAfter: number; now: Date; since: Date; seenAt: Date | null; movedAt: Date | null }[]>`
    SELECT h.id AS "shiftId", p.id AS "placeId", p.still_after AS "stillAfter", p.away_after AS "awayAfter", now() AS now,
           v.moved_at AS "movedAt",
           -- A guard walking the patrol isn't missing from the post.
           greatest(v.until_at, (SELECT max(w.until_at) FROM visits w JOIN places q ON q.id = w.place_id AND q.kind = 'stop' WHERE w.until_at > h.started_at)) AS "seenAt",
           greatest(h.started_at, l.started_at,
             (SELECT max(ends_at) FROM breaks WHERE shift_id = h.id),
             (SELECT max(ended_at) FROM alarms WHERE shift_id = h.id AND kind IN ('awake', 'still', 'away'))) AS since
    FROM shifts h JOIN places p ON p.id = h.place_id
    JOIN LATERAL (SELECT started_at, until_at FROM looks WHERE place_id = p.id ORDER BY until_at DESC LIMIT 1) l ON true
    LEFT JOIN LATERAL (SELECT until_at, moved_at FROM visits WHERE place_id = p.id ORDER BY until_at DESC LIMIT 1) v ON true
    WHERE h.ended_at IS NULL
      AND l.until_at > now() - interval '15 seconds' -- a blind camera knows nothing. It has an alarm of its own
      AND NOT EXISTS (SELECT 1 FROM breaks WHERE shift_id = h.id AND ends_at > now())
      AND NOT EXISTS (SELECT 1 FROM alarms WHERE shift_id = h.id AND ended_at IS NULL)`
  for (const p of posts) {
    const kind = postTrouble({ ...p, now: ms(p.now)!, since: ms(p.since)!, seenAt: ms(p.seenAt), movedAt: ms(p.movedAt) })
    if (kind) await tx`INSERT INTO alarms (kind, shift_id, place_id, picture) SELECT ${kind}, ${p.shiftId}, id, picture FROM places WHERE id = ${p.placeId} ON CONFLICT DO NOTHING`
  }
}

type PlaceSpan = Span & { placeId: number }
const spans = (tx: TransactionSql | typeof sql, table: 'looks' | 'visits', from: Date, to: Date) => tx<PlaceSpan[]>`
  SELECT place_id AS "placeId", extract(epoch FROM started_at)::float8 * 1000 AS "from", extract(epoch FROM until_at)::float8 * 1000 AS "to"
  FROM ${sql(table)} WHERE until_at > ${from} AND started_at < ${to}`

/** The round being walked now. A round starts when the last one ended, or when the first guard signed on. */
async function round(tx: TransactionSql | typeof sql, every: number, changed: number) {
  const [{ start, now }] = await tx<{ start: Date | null; now: Date }[]>`
    SELECT greatest((SELECT min(started_at) FROM shifts WHERE ended_at IS NULL), (SELECT max(due_at) FROM rounds), ${new Date(changed)}) AS start, now() AS now`
  const from = ms(start)!
  return { window: { from, to: from + every * 60_000 }, now: ms(now)! }
}
async function checkStops(tx: TransactionSql | typeof sql, window: Span): Promise<StopCheck[]> {
  const [from, to] = [new Date(window.from), new Date(window.to)]
  const stops = await tx<{ id: number; name: string; stay: number }[]>`SELECT id, name, stay FROM places WHERE kind = 'stop' AND removed_at IS NULL ORDER BY id`
  const [visits, looks] = [await spans(tx, 'visits', from, to), await spans(tx, 'looks', from, to)]
  const at = (list: PlaceSpan[], id: number) => list.filter((s) => s.placeId === id)
  return stops.map((s) => ({ name: s.name, result: checkStop(window, at(visits, s.id), at(looks, s.id), s.stay) }))
}

/** When a round's time is up, judge it once and write it down. */
export async function watchPatrol(tx: TransactionSql, every: number, changed: number) {
  const { window, now } = await round(tx, every, changed)
  if (now < window.to) return
  const stops = await checkStops(tx, window)
  if (!stops.length) return
  const [made] = await tx<{ id: number }[]>`
    INSERT INTO rounds (started_at, due_at, stops) VALUES (${new Date(window.from)}, ${new Date(window.to)}, ${tx.json(stops)}) ON CONFLICT DO NOTHING RETURNING id`
  if (made && stops.some((s) => s.result === 'skipped' || s.result === 'quick')) await tx`INSERT INTO alarms (kind, round_id) VALUES ('patrol', ${made.id})`
}

export type Patrol = { due: number; stops: { name: string; done: boolean }[] }
export async function patrolNow(): Promise<Patrol | null> {
  const [s] = await sql<{ every: number | null; changed: Date }[]>`SELECT patrol_every AS every, changed_at AS changed FROM cover`
  if (!s.every) return null
  const { window, now } = await round(sql, s.every, ms(s.changed)!)
  const stops = await checkStops(sql, { from: window.from, to: now })
  return stops.length ? { due: window.to, stops: stops.map(({ name, result }) => ({ name, done: result === 'done' })) } : null
}

export async function startBreak(minutes: number, userId: number) {
  await sql.begin(async (tx) => {
    const [h] = await tx<{ id: number }[]>`SELECT id FROM shifts WHERE user_id = ${userId} AND ended_at IS NULL FOR UPDATE`
    if (!h) return
    const [made] = await tx`
      INSERT INTO breaks (shift_id, ends_at) SELECT ${h.id}, now() + make_interval(mins => ${minutes})
      WHERE NOT EXISTS (SELECT 1 FROM breaks WHERE shift_id = ${h.id} AND ends_at > now()) RETURNING id`
    if (!made) return
    // Asking for a break proves they're awake.
    await tx`UPDATE alarms SET answered_at = now(), answered_by = ${userId}, ended_at = now() WHERE shift_id = ${h.id} AND ended_at IS NULL AND answered_at IS NULL`
    await log(tx, userId, 'took a break', { detail: `${minutes} minutes` })
  })
}
export async function endBreak(userId: number) {
  await sql`UPDATE breaks SET ends_at = now() WHERE ends_at > now() AND shift_id = (SELECT id FROM shifts WHERE user_id = ${userId} AND ended_at IS NULL)`
}

// ---- The scorecard

export type ScoredShift = {
  id: number; guard: string; startedAt: string; endedAt: string | null; post: string | null
  present: number | null // share of the time the camera could see the post, breaks left out
  asked: number; answered: number; woken: number; wakeSeconds: number | null; rounds: number; roundsDone: number; roundsUnseen: number; breakMinutes: number
}
export async function scoreShifts(which: PendingQuery<Row[]>): Promise<ScoredShift[]> {
  const shifts = await sql<(Omit<ScoredShift, 'present' | 'breakMinutes' | 'rounds' | 'roundsDone' | 'roundsUnseen'> & { placeId: number | null; until: Date; breaks: Span[] })[]>`
    SELECT h.id, u.name AS guard, h.started_at AS "startedAt", h.ended_at AS "endedAt", least(coalesce(h.ended_at, h.ends_at), now()) AS until,
           h.place_id AS "placeId", p.name AS post, a.*,
           coalesce((SELECT json_agg(json_build_object('from', extract(epoch FROM b.started_at) * 1000, 'to', extract(epoch FROM least(b.ends_at, h.ended_at, now())) * 1000))
                     FROM breaks b WHERE b.shift_id = h.id), '[]') AS breaks
    FROM shifts h JOIN users u ON u.id = h.user_id LEFT JOIN places p ON p.id = h.place_id
    CROSS JOIN LATERAL (
      SELECT count(*) FILTER (WHERE m.kind = 'awake')::int AS asked,
             count(*) FILTER (WHERE m.kind = 'awake' AND m.answered_by = h.user_id AND k.alarm_id IS NULL)::int AS answered,
             count(*) FILTER (WHERE m.kind IN ('still', 'away'))::int AS woken,
             avg(extract(epoch FROM coalesce(m.answered_at, m.ended_at) - m.started_at)) FILTER (WHERE m.kind IN ('still', 'away'))::float8 AS "wakeSeconds"
      FROM alarms m LEFT JOIN calls k ON k.alarm_id = m.id AND k.role = 'commander' WHERE m.shift_id = h.id) a
    WHERE ${which} ORDER BY h.started_at`
  if (!shifts.length) return []
  const [from, to] = [new Date(Math.min(...shifts.map((h) => Date.parse(h.startedAt)))), new Date(Math.max(...shifts.map((h) => ms(h.until)!)))]
  const [visits, looks, rounds] = await Promise.all([spans(sql, 'visits', from, to), spans(sql, 'looks', from, to),
    sql<{ due: number; stops: StopCheck[] }[]>`SELECT extract(epoch FROM due_at)::float8 * 1000 AS due, stops FROM rounds WHERE due_at > ${from} AND due_at <= ${to}`])
  return shifts.map(({ placeId, until, breaks, ...h }) => {
    const shift = { from: Date.parse(h.startedAt), to: ms(until)! }
    const work = without(shift, breaks)
    const watched = inside(looks.filter((l) => l.placeId === placeId), work)
    const walked = rounds.filter((r) => r.due > shift.from && r.due <= shift.to)
    const all = (r: { stops: StopCheck[] }, ok: string[]) => r.stops.every((s) => ok.includes(s.result))
    const done = walked.filter((r) => all(r, ['done'])).length
    return {
      ...h, breakMinutes: Math.round(inside(breaks, [shift]) / 60_000),
      present: watched > 0 ? Math.min(1, inside(visits.filter((v) => v.placeId === placeId), work) / watched) : null,
      rounds: walked.length, roundsDone: done, roundsUnseen: walked.filter((r) => all(r, ['done', 'unseen'])).length - done,
    }
  })
}
