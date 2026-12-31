import 'server-only'
import type { TransactionSql } from 'postgres'
import { answerAlarm } from './cover'
import { sql } from './db'
import { battery, type DroneModel, type FlightTimes, landing, plan, quickest } from './drone-rules'
import { confirmAlert, log, openIncident } from './incidents'
import type { LatLng } from './geo'
import { placeOf } from './places'
import { isPractice, PRACTICE_SITE } from './practice'
import type { User } from './types'

export type Scene = 'intruder' | 'guard'
export type Flight = FlightTimes & {
  id: number; unitId: string; drone: string; sentBy: string; reason: string; scene: Scene
  recalledBy: string | null; spottedAt: string | null; people: number | null
  incidentId: number | null; reference: string | null
}
const FLIGHT = sql`
  SELECT f.id, f.unit_id AS "unitId", u.name AS drone, s.name AS "sentBy", f.reason, f.scene, f.battery,
         json_build_object('lat', f.from_lat, 'lng', f.from_lng) AS "from", json_build_object('lat', f.to_lat, 'lng', f.to_lng) AS "to",
         f.launched_at AS "launchedAt", f.arrives_at AS "arrivesAt", f.turns_at AS "turnsAt", f.lands_at AS "landsAt",
         r.name AS "recalledBy", f.spotted_at AS "spottedAt", f.people, f.incident_id AS "incidentId", i.reference
  FROM flights f JOIN units u ON u.id = f.unit_id JOIN users s ON s.id = f.user_id
  LEFT JOIN users r ON r.id = f.recalled_by LEFT JOIN incidents i ON i.id = f.incident_id`
export const getFlight = async (id: number): Promise<Flight | null> => (await sql<Flight[]>`${FLIGHT} WHERE f.id = ${id}`)[0] ?? null
export const listFlights = (limit: number) => sql<Flight[]>`${FLIGHT} ORDER BY f.id DESC LIMIT ${limit}`

export type Drone = DroneModel & LatLng & { id: string; name: string; battery: number; busy: string | null; flightId: number | null }
type DroneRow = DroneModel & LatLng & { id: string; name: string; incident: string | null; last: (Pick<FlightTimes, 'launchedAt' | 'landsAt' | 'battery'> & { id: number }) | null }
async function drones(tx: TransactionSql | typeof sql): Promise<Drone[]> {
  const rows = await tx<DroneRow[]>`
    SELECT u.id, u.name, u.lat, u.lng, d.speed, d.minutes, d.charge_minutes AS "chargeMinutes",
           (SELECT i.reference FROM incidents i WHERE i.unit_id = u.id AND i.status <> 'closed' AND i.archived_at IS NULL LIMIT 1) AS incident,
           (SELECT json_build_object('id', f.id, 'launchedAt', f.launched_at, 'landsAt', f.lands_at, 'battery', f.battery)
            FROM flights f WHERE f.unit_id = u.id ORDER BY f.id DESC LIMIT 1) AS last
    FROM drones d JOIN units u ON u.id = d.unit_id ORDER BY u.name`
  const now = Date.now()
  return rows.map(({ last, incident, ...d }) => {
    const flying = !!last && Date.parse(last.landsAt) > now
    return { ...d, battery: battery(d, last, now), busy: flying ? 'In the air' : incident, flightId: flying ? last.id : null }
  })
}
export const listDrones = () => drones(sql)

// ---- Where a drone can be sent. The page only passes a key: the position always comes from here.
export type Target = LatLng & { key: string; text: string; scene: Scene }
export async function listTargets(): Promise<Target[]> {
  const [guards, alerts, incidents] = await Promise.all([
    sql<(LatLng & { id: number; text: string })[]>`
      SELECT m.id, c.lat, c.lng, w.name || CASE m.kind WHEN 'still' THEN ' isn’t moving at ' ELSE ' has left ' END || p.name AS text
      FROM alarms m JOIN places p ON p.id = m.place_id JOIN cameras c ON c.id = p.camera_id JOIN shifts h ON h.id = m.shift_id JOIN users w ON w.id = h.user_id
      WHERE m.ended_at IS NULL AND m.kind IN ('still', 'away') AND c.lat IS NOT NULL AND EXISTS (SELECT 1 FROM calls k WHERE k.alarm_id = m.id) ORDER BY m.id`,
    sql<(LatLng & { id: number; text: string })[]>`
      SELECT a.id, c.lat, c.lng, initcap(a.label) || ' in the zone, ' || c.name AS text
      FROM alerts a JOIN cameras c ON c.id = a.camera_id WHERE a.state = 'pending' AND c.lat IS NOT NULL ORDER BY a.id DESC LIMIT 5`,
    // Only where somebody gave an exact position. A drone can't look at the middle of a whole area.
    sql<(LatLng & { id: number; text: string })[]>`
      SELECT i.id, i.lat, i.lng, i.reference || coalesce(', ' || i.lga, '') AS text FROM incidents i
      WHERE i.status <> 'closed' AND i.archived_at IS NULL AND i.lat IS NOT NULL
        AND NOT (i.source = 'tip' AND NOT EXISTS (SELECT 1 FROM tips t WHERE t.incident_id = i.id AND t.lat = i.lat AND t.lng = i.lng))
      ORDER BY i.id DESC LIMIT 200`,
  ])
  return [
    ...guards.map(({ id, ...t }) => ({ ...t, key: `alarm-${id}`, scene: 'guard' as const })),
    ...alerts.map(({ id, ...t }) => ({ ...t, key: `alert-${id}`, scene: 'intruder' as const })),
    ...(isPractice() ? [{ key: 'practice', text: 'Practice yard', scene: 'intruder' as const, ...PRACTICE_SITE }] : []),
    ...incidents.map(({ id, ...t }) => ({ ...t, key: `incident-${id}`, scene: 'intruder' as const })),
  ]
}

/** Sends a drone, or says why it can't go. */
export async function sendDrone(unitId: string, key: string, user: User): Promise<{ flight: number } | { problem: string }> {
  const target = (await listTargets()).find((t) => t.key === key)
  if (!target) return { problem: 'That is no longer waiting. Choose another place.' }
  return sql.begin(async (tx) => {
    await tx`SELECT 1 FROM drones WHERE unit_id = ${unitId} FOR UPDATE` // two people can't send the same drone at once
    const drone = (await drones(tx)).find((d) => d.id === unitId)
    if (!drone) return { problem: 'That drone doesn’t exist.' }
    if (drone.busy) return { problem: `${drone.name} is already out.` }
    const p = plan(drone, drone.battery, drone, target)
    if (!p.ok) return { problem: p.why === 'far' ? `That is too far for ${drone.name}.` : `${drone.name} needs to charge first.` }
    const [kind, id] = key.split('-') as [string, string | undefined]
    const link = (name: string) => (kind === name ? Number(id) : null)
    const [flight] = await tx<{ id: number }[]>`
      INSERT INTO flights (unit_id, user_id, reason, scene, alert_id, alarm_id, incident_id, from_lat, from_lng, to_lat, to_lng, battery, arrives_at, turns_at, lands_at)
      VALUES (${unitId}, ${user.id}, ${target.text}, ${target.scene}, ${link('alert')}, ${link('alarm')}, ${link('incident')}, ${drone.lat}, ${drone.lng}, ${target.lat}, ${target.lng}, ${drone.battery},
              now() + make_interval(secs => ${p.seconds}), now() + make_interval(secs => ${p.seconds + p.stay}), now() + make_interval(secs => ${2 * p.seconds + p.stay})) RETURNING id`
    await log(tx, user.id, 'sent a drone', { alertId: link('alert') ?? undefined, incidentId: link('incident') ?? undefined, detail: `${drone.name}: ${target.text}` })
    return { flight: flight.id }
  })
}

/** From the alarm itself: the quickest drone goes, and the alarm counts as answered. If none can go, it keeps ringing. */
export async function sendToAlarm(alarmId: number, user: User): Promise<{ flight: number } | { problem: string }> {
  const target = (await listTargets()).find((t) => t.key === `alarm-${alarmId}`)
  if (!target) return { problem: 'That alarm is over.' }
  const best = quickest((await listDrones()).map((d) => ({ ...d, plan: plan(d, d.battery, d, target) })))
  if (!best) return { problem: 'No drone can go right now.' }
  const sent = await sendDrone(best.id, target.key, user)
  if ('flight' in sent) await answerAlarm(alarmId, user)
  return sent
}

export async function recallDrone(id: number, userId: number): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [f] = await tx<{ launchedAt: string; arrivesAt: string; drone: string; incidentId: number | null }[]>`
      SELECT f.launched_at AS "launchedAt", f.arrives_at AS "arrivesAt", u.name AS drone, f.incident_id AS "incidentId"
      FROM flights f JOIN units u ON u.id = f.unit_id WHERE f.id = ${id} AND f.turns_at > now() FOR UPDATE OF f`
    if (!f) return false // already on its way home
    const now = Math.max(Date.now(), Date.parse(f.launchedAt))
    await tx`UPDATE flights SET turns_at = ${new Date(now)}, lands_at = ${new Date(landing(f, now))}, recalled_by = ${userId} WHERE id = ${id}`
    await log(tx, userId, 'called a drone back', { incidentId: f.incidentId ?? undefined, detail: f.drone })
    return true
  })
}

/** What the drone found becomes an incident, once. An alert is confirmed instead, so the same event is never counted twice. */
export async function reportFlight(id: number, user: User): Promise<number | null> {
  const [f] = await sql<{ alert: number | null; incident: number | null; scene: Scene; reason: string; drone: string; lat: number; lng: number; people: number | null }[]>`
    SELECT f.alert_id AS alert, f.incident_id AS incident, f.scene, f.reason, u.name AS drone, f.to_lat AS lat, f.to_lng AS lng, f.people
    FROM flights f JOIN units u ON u.id = f.unit_id WHERE f.id = ${id}`
  if (!f) return null
  if (f.incident) return f.incident
  if (f.alert) {
    const made = await confirmAlert(f.alert, user.id)
    const [old] = made ? [made] : await sql<{ id: number }[]>`SELECT id FROM incidents WHERE alert_id = ${f.alert}`
    if (!old) return null // somebody dismissed the alert meanwhile
    await sql`UPDATE flights SET incident_id = ${old.id} WHERE id = ${id}`
    return old.id
  }
  return sql.begin(async (tx) => {
    const [free] = await tx`SELECT 1 FROM flights WHERE id = ${id} AND incident_id IS NULL FOR UPDATE`
    if (!free) return null
    const saw = f.people ? `The AI saw ${f.people === 1 ? 'one person' : `${f.people} people`}.` : 'The AI saw nobody.'
    const at = { lat: f.lat, lng: f.lng }
    const made = await openIncident(tx, {
      source: 'pin', kind: f.scene === 'guard' ? 'other' : 'intrusion', priority: 'high', summary: `${f.reason}. Checked by ${f.drone}. ${saw}`,
      practice: isPractice(), ...at, ...placeOf(at),
    }, user.id)
    await tx`UPDATE flights SET incident_id = ${made.id} WHERE id = ${id}`
    return made.id
  })
}
