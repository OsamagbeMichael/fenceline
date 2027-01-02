import 'server-only'
import type { TransactionSql } from 'postgres'
import { BLIND, type AlarmKind, type Called, calledBy, type CoverSettings, LATE, nightStart } from './cover-rules'
import { sql } from './db'
import { type ScoredShift, scoreShifts, watchPatrol, watchPosts } from './guard'
import { log } from './incidents'
import { onDemand } from './on-demand'
import { patrolText, type StopCheck } from './guard-rules'
import type { Box, Point, Role, User } from './types'

/** Night cover. The timer runs here, on the server, so a closed laptop or a sleeping guard can't stop it. */
const EVERY = 5_000
const AWAKE_ANYWAY = 15 // minutes. Somebody who just handled an alarm needn't be asked if they're awake

const SETTINGS = sql`commander_after AS "commanderAfter", commissioner_after AS "commissionerAfter", check_every AS "checkEvery",
  to_char(night_from, 'HH24:MI') AS "nightFrom", to_char(night_to, 'HH24:MI') AS "nightTo", patrol_every AS "patrolEvery"`
export const coverSettings = async () => (await sql<CoverSettings[]>`SELECT ${SETTINGS} FROM cover`)[0]

/** One look at everything. Each step can run twice without doing anything twice. */
export async function tick() {
  await sql.begin(async (tx) => {
    // If two servers run, only one looks at a time.
    const [{ mine }] = await tx<{ mine: boolean }[]>`SELECT pg_try_advisory_xact_lock(3042) AS mine`
    if (!mine) return
    const [s] = await tx<(CoverSettings & { changedAt: string; slept: boolean })[]>`
      SELECT ${SETTINGS}, changed_at AS "changedAt", coalesce(ticked_at < now() - make_interval(secs => ${BLIND}), true) AS slept FROM cover`
    await tx`UPDATE cover SET ticked_at = now()`

    // 1. Close what is finished.
    await tx`UPDATE alarms m SET answered_at = a.reviewed_at, answered_by = a.reviewed_by, ended_at = now()
             FROM alerts a WHERE a.id = m.alert_id AND m.ended_at IS NULL AND a.state <> 'pending'`
    await tx`UPDATE shifts SET ended_at = ends_at WHERE ended_at IS NULL AND ends_at <= now()`
    await tx`UPDATE alarms m SET ended_at = now() FROM shifts h WHERE h.id = m.shift_id AND h.ended_at IS NOT NULL AND m.ended_at IS NULL`

    // 2. Start new alarms.
    const night = nightStart(new Date(), s.nightFrom, s.nightTo)
    const since = night && new Date(Math.max(night.getTime(), Date.parse(s.changedAt))) // changing the hours never wakes up old alerts
    // An alert saved late still counts if the camera saw it during the shift.
    await tx`
      INSERT INTO alarms (kind, alert_id)
      SELECT 'alert', a.id FROM alerts a JOIN cameras c ON c.id = a.camera_id
      WHERE a.state = 'pending' AND NOT c.practice AND NOT EXISTS (SELECT 1 FROM alarms m WHERE m.alert_id = a.id)
        AND (EXISTS (SELECT 1 FROM shifts h WHERE a.created_at >= h.started_at AND a.created_at < coalesce(h.ended_at, 'infinity'))
             OR a.created_at >= ${since}::timestamptz)
      ON CONFLICT DO NOTHING`
    const [{ guarded }] = await tx<{ guarded: boolean }[]>`SELECT EXISTS (SELECT 1 FROM shifts WHERE ended_at IS NULL) AS guarded`
    // On a free host the camera service is asleep when nobody watches, so silence doesn't mean a cut cable.
    if (!s.slept && !onDemand()) await cameras(tx, guarded || !!night)
    await awakeChecks(tx, s.checkEvery)
    await watchPosts(tx)
    if (guarded && s.patrolEvery) await watchPatrol(tx, s.patrolEvery, Date.parse(s.changedAt))
    if (guarded || !night) await tx`UPDATE alarms SET ended_at = now() WHERE kind = 'nobody' AND ended_at IS NULL`
    else {
      // Counted from the start of the night, or from when the last guard left. Once for each gap.
      await tx`
        INSERT INTO alarms (kind)
        SELECT 'nobody' FROM (SELECT greatest(${since}::timestamptz, (SELECT max(ended_at) FROM shifts)) AS since) gap
        WHERE gap.since < now() - make_interval(secs => ${LATE})
          AND NOT EXISTS (SELECT 1 FROM alarms WHERE kind = 'nobody' AND started_at >= gap.since) ON CONFLICT DO NOTHING`
    }

    // 3. Call the next person about anything nobody has answered.
    const open = await tx<{ id: number; age: number }[]>`
      SELECT id, extract(epoch FROM now() - started_at)::float8 AS age FROM alarms WHERE ended_at IS NULL AND answered_at IS NULL`
    const due = open.flatMap((m) => calledBy(m.age, s).map((role) => ({ alarm_id: m.id, role })))
    if (due.length) await tx`INSERT INTO calls ${tx(due)} ON CONFLICT DO NOTHING`
  })
}

async function cameras(tx: TransactionSql, covered: boolean) {
  await tx`UPDATE alarms m SET ended_at = now() FROM cameras c
           WHERE c.id = m.camera_id AND m.ended_at IS NULL AND c.seen_at > now() - make_interval(secs => ${BLIND})`
  // A camera that has never sent a picture was never set up, so it can't go down.
  if (covered) await tx`
    INSERT INTO alarms (kind, camera_id) SELECT 'camera', id FROM cameras
    WHERE NOT practice AND seen_at < now() - make_interval(secs => ${BLIND})
      AND NOT EXISTS (SELECT 1 FROM alarms m WHERE m.camera_id = cameras.id AND m.ended_at IS NULL) ON CONFLICT DO NOTHING`
}

async function awakeChecks(tx: TransactionSql, every: number | null) {
  if (!every) return
  // A random gap, from half to one and a half times the average, so nobody can learn the rhythm.
  const due = await tx<{ id: number; busy: boolean; resting: boolean }[]>`
    UPDATE shifts h SET next_check_at = now() + make_interval(secs => ${every * 60} * (0.5 + random()))
    WHERE ended_at IS NULL AND next_check_at <= now()
    RETURNING id, EXISTS (SELECT 1 FROM breaks b WHERE b.shift_id = h.id AND b.ends_at > now()) AS resting,
              (EXISTS (SELECT 1 FROM alerts WHERE reviewed_by = h.user_id AND reviewed_at > now() - make_interval(mins => ${AWAKE_ANYWAY}))
                OR EXISTS (SELECT 1 FROM alarms WHERE answered_by = h.user_id AND answered_at > now() - make_interval(mins => ${AWAKE_ANYWAY}))) AS busy`
  for (const h of due) if (!h.busy && !h.resting) await tx`INSERT INTO alarms (kind, shift_id) VALUES ('awake', ${h.id}) ON CONFLICT DO NOTHING`
}

/** Started once by instrumentation.ts when the server starts. */
export function startTimer() {
  const store = globalThis as unknown as { coverTimer?: boolean }
  if (store.coverTimer) return
  store.coverTimer = true
  let failing = false
  const loop = async () => {
    try {
      await tick()
      if (failing) console.log('Night cover is running again.')
      failing = false
    } catch (e) {
      if (!failing) console.error('Night cover can’t run, will keep trying:', (e as Error).message)
      failing = true
    }
    setTimeout(loop, EVERY)
  }
  loop()
}

/** Used instead of the timer. Any number of open pages lead to at most one look every few seconds. */
export async function tickIfDue() {
  if (!onDemand()) return
  const [{ due }] = await sql<{ due: boolean }[]>`SELECT coalesce(ticked_at < now() - make_interval(secs => ${EVERY / 1000}), true) AS due FROM cover`
  if (due) await tick()
}

export const coverRuns = async () => (await sql<{ ok: boolean }[]>`SELECT coalesce(ticked_at > now() - interval '30 seconds', false) AS ok FROM cover`)[0].ok

// ---- What each person sees

export type Shift = { id: number; startedAt: string; endsAt: string; placeId: number | null; breakEnds: string | null }
export const myShift = async (userId: number): Promise<Shift | null> => (await sql<Shift[]>`
  SELECT id, started_at AS "startedAt", ends_at AS "endsAt", place_id AS "placeId",
         (SELECT max(ends_at) FROM breaks b WHERE b.shift_id = shifts.id AND b.ends_at > now()) AS "breakEnds"
  FROM shifts WHERE user_id = ${userId} AND ended_at IS NULL AND ends_at > now()`)[0] ?? null

/** An alarm ringing for you. `called` is false when you are the guard, true when the guard didn't answer. */
export type Ring = {
  id: number; kind: AlarmKind; called: boolean; age: number; camera: string | null; guard: string | null
  place: string | null; pictured: boolean; flyable: boolean; alertId: number | null; label: string | null; box: Box | null; zone: Point[] | null; problem: string | null
}
const role = (r: Role): Called | '' => (r === 'commander' || r === 'commissioner' ? r : '')
/** Yours if you're on shift (an awake check only if it's your own), or if you've been called about it. */
const yours = (u: User) => sql`(
  EXISTS (SELECT 1 FROM calls k WHERE k.alarm_id = m.id AND k.role = ${role(u.role)})
  OR (m.kind <> 'nobody' AND EXISTS (SELECT 1 FROM shifts g WHERE g.user_id = ${u.id} AND g.ended_at IS NULL AND (m.shift_id IS NULL OR m.shift_id = g.id))))`

/** A guard is woken first: it takes one tap, and then they can deal with the intruder. */
const wakes = (r: Ring) => !r.called && ['awake', 'still', 'away'].includes(r.kind)
export const ringing = async (u: User): Promise<Ring[]> => (await sql<(Ring & { stops: StopCheck[] | null })[]>`
  SELECT m.id, m.kind, extract(epoch FROM now() - m.started_at)::int AS age, c.name AS camera, w.name AS guard,
         EXISTS (SELECT 1 FROM calls k WHERE k.alarm_id = m.id AND k.role = ${role(u.role)}) AS called,
         p.name AS place, m.picture IS NOT NULL AS pictured, pc.lat IS NOT NULL AS flyable, r.stops, a.id AS "alertId", a.label, a.box, a.zone
  FROM alarms m LEFT JOIN places p ON p.id = m.place_id LEFT JOIN cameras pc ON pc.id = p.camera_id LEFT JOIN rounds r ON r.id = m.round_id LEFT JOIN alerts a ON a.id = m.alert_id LEFT JOIN cameras c ON c.id = coalesce(a.camera_id, m.camera_id)
  LEFT JOIN shifts h ON h.id = m.shift_id LEFT JOIN users w ON w.id = h.user_id
  WHERE m.ended_at IS NULL AND m.answered_at IS NULL AND (a.id IS NULL OR a.state = 'pending') AND ${yours(u)}
  ORDER BY (m.kind = 'alert') DESC, m.id`).map(({ stops, ...r }) => ({ ...r, problem: stops && patrolText(stops) })).sort((a, b) => Number(wakes(b)) - Number(wakes(a)))

/** Someone is awake and on it. An alert isn't answered this way: it has to be confirmed or dismissed. */
export async function answerAlarm(id: number, u: User): Promise<boolean> {
  const [done] = await sql`
    UPDATE alarms m SET answered_at = now(), answered_by = ${u.id}, ended_at = CASE WHEN kind = 'camera' THEN NULL ELSE now() END
    WHERE id = ${id} AND kind <> 'alert' AND answered_at IS NULL AND ended_at IS NULL AND ${yours(u)} RETURNING id`
  return !!done
}

export async function startShift(hours: number, placeId: number | null, userId: number) {
  await sql.begin(async (tx) => {
    const [{ every }] = await tx<{ every: number | null }[]>`SELECT check_every AS every FROM cover`
    const [made] = await tx`
      INSERT INTO shifts (user_id, place_id, ends_at, next_check_at)
      VALUES (${userId}, (SELECT id FROM places WHERE id = ${placeId} AND kind = 'post' AND removed_at IS NULL), now() + make_interval(hours => ${hours}), now() + make_interval(secs => ${(every ?? 30) * 60} * (0.5 + random())))
      ON CONFLICT DO NOTHING RETURNING id`
    if (made) await log(tx, userId, 'started a shift', { detail: `${hours} hours` })
  })
}
export async function endShift(userId: number) {
  await sql.begin(async (tx) => {
    const [h] = await tx<{ id: number }[]>`UPDATE shifts SET ended_at = now() WHERE user_id = ${userId} AND ended_at IS NULL RETURNING id`
    if (h) await log(tx, userId, 'ended their shift')
  })
}

export async function saveCover(s: CoverSettings, userId: number) {
  await sql.begin(async (tx) => {
    await tx`UPDATE cover SET commander_after = ${s.commanderAfter}, commissioner_after = ${s.commissionerAfter}, check_every = ${s.checkEvery},
             night_from = ${s.nightFrom}, night_to = ${s.nightTo}, patrol_every = ${s.patrolEvery}, changed_at = now()`
    // Bring forward checks that were planned with a longer gap.
    if (s.checkEvery) await tx`UPDATE shifts SET next_check_at = least(next_check_at, now() + make_interval(secs => ${s.checkEvery * 60} * (0.5 + random()))) WHERE ended_at IS NULL`
    await log(tx, userId, 'changed night cover')
  })
}
/** Asks every guard on shift right now. Returns how many. */
export async function askNow(userId: number): Promise<number> {
  return sql.begin(async (tx) => {
    const asked = await tx`INSERT INTO alarms (kind, shift_id) SELECT 'awake', id FROM shifts WHERE ended_at IS NULL AND ends_at > now() ON CONFLICT DO NOTHING RETURNING id`
    if (asked.length) await log(tx, userId, 'sent an awake check')
    return asked.length
  })
}

// ---- The report

/** A night runs from noon to noon, so 23:00 and 04:00 land in the same report. */
const nightOf = (column: ReturnType<typeof sql>) => sql`to_char((${column} AT TIME ZONE 'Africa/Lagos') - interval '12 hours', 'YYYY-MM-DD')`
export type NightAlarm = {
  id: number; kind: AlarmKind; startedAt: string; camera: string | null; guard: string | null; label: string | null; alertId: number | null; place: string | null; pictured: boolean; problem: string | null
  answeredBy: string | null; took: number | null; endedAt: string | null; result: 'confirmed' | 'dismissed' | 'pending' | null; calls: { role: Called; at: string }[]
}
export const nights = async () => (await sql<{ night: string }[]>`
  SELECT DISTINCT night FROM (SELECT ${nightOf(sql`started_at`)} AS night FROM shifts UNION ALL SELECT ${nightOf(sql`started_at`)} FROM alarms) n
  ORDER BY 1 DESC LIMIT 14`).map((n) => n.night)

export async function nightReport(night: string): Promise<{ shifts: ScoredShift[]; alarms: NightAlarm[] }> {
  const [shifts, alarms] = await Promise.all([
    scoreShifts(sql`${nightOf(sql`h.started_at`)} = ${night}`),
    sql<(NightAlarm & { stops: StopCheck[] | null })[]>`
      SELECT m.id, p.name AS place, m.picture IS NOT NULL AS pictured, r.stops, m.kind, m.started_at AS "startedAt", c.name AS camera, g.name AS guard, a.label, a.id AS "alertId", w.name AS "answeredBy",
             extract(epoch FROM m.answered_at - m.started_at)::float8 AS took, m.ended_at AS "endedAt", a.state AS result,
             coalesce((SELECT json_agg(json_build_object('role', k.role, 'at', k.at) ORDER BY k.at, k.role) FROM calls k WHERE k.alarm_id = m.id), '[]') AS calls
      FROM alarms m LEFT JOIN alerts a ON a.id = m.alert_id LEFT JOIN cameras c ON c.id = coalesce(a.camera_id, m.camera_id)
      LEFT JOIN places p ON p.id = m.place_id LEFT JOIN rounds r ON r.id = m.round_id LEFT JOIN shifts h ON h.id = m.shift_id LEFT JOIN users g ON g.id = h.user_id LEFT JOIN users w ON w.id = m.answered_by
      WHERE ${nightOf(sql`m.started_at`)} = ${night} ORDER BY m.started_at LIMIT 200`,
  ])
  return { shifts, alarms: alarms.map(({ stops, ...m }) => ({ ...m, problem: stops && patrolText(stops) })) }
}

/** For the spreadsheet: every shift of the last 30 nights, or of one night. */
export const shiftsSince = (night: string | null) => scoreShifts(night
  ? sql`${nightOf(sql`h.started_at`)} = ${night}` : sql`h.started_at > now() - interval '30 days'`)
