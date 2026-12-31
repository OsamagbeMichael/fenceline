import 'server-only'
import type { TransactionSql } from 'postgres'
import { sql } from './db'
import { type FlightTimes, where } from './drone-rules'
import { placeOf } from './places'
import type { Alert, Camera, Incident, Kind, LogEntry, Point, Priority, Source, Status, Unit } from './types'
import { canMove } from './workflow'

export const listCameras = () => sql<Camera[]>`SELECT id, name, lat, lng, zone, practice FROM cameras ORDER BY practice, id DESC`

export async function pendingAlerts(): Promise<{ alerts: Alert[]; total: number }> {
  const alerts = await sql<Alert[]>`
    SELECT a.id, a.camera_id AS "cameraId", c.name AS camera, a.label, a.box, a.zone, a.created_at AS "createdAt"
    FROM alerts a JOIN cameras c ON c.id = a.camera_id
    WHERE a.state = 'pending' ORDER BY a.created_at, a.id LIMIT 20` // the longest wait comes first
  const [{ total }] = await sql<{ total: number }[]>`
    SELECT count(*)::int AS total FROM alerts WHERE state = 'pending'`
  return { alerts, total }
}

const INCIDENT = sql`
  SELECT i.id, i.reference, i.status, i.outcome, i.created_at AS "createdAt", i.source, i.kind, i.priority, i.agency,
         i.summary, i.state, i.lga, i.lat, i.lng, i.unit_id AS "unitId", u.name AS unit, i.practice, i.operation_id AS "operationId", o.name AS operation,
         a.id AS "alertId", a.camera_id AS "cameraId", c.name AS camera, a.label, a.box, a.zone, a.created_at AS "seenAt",
         (SELECT count(DISTINCT t.sender)::int FROM tips t WHERE t.incident_id = i.id) AS phones,
         (SELECT count(*)::int FROM tips t WHERE t.incident_id = i.id AND t.sender IS NULL) AS unsigned,
         (i.source = 'tip' AND NOT EXISTS (SELECT 1 FROM tips t WHERE t.incident_id = i.id AND t.lat = i.lat AND t.lng = i.lng)) AS guessed
  FROM incidents i
  LEFT JOIN alerts a ON a.id = i.alert_id LEFT JOIN cameras c ON c.id = a.camera_id LEFT JOIN units u ON u.id = i.unit_id
  LEFT JOIN operations o ON o.id = i.operation_id`

type Filter = { limit?: number; openOnly?: boolean; unitId?: string; operationId?: number; id?: number; state?: string; kind?: string; before?: number; newest?: boolean }
export async function listIncidents({ limit = 50, openOnly = false, unitId, operationId, id, state, kind, before, newest = false }: Filter = {}): Promise<Incident[]> {
  return sql<Incident[]>`
    ${INCIDENT} WHERE i.archived_at IS NULL
      ${openOnly ? sql`AND i.status <> 'closed'` : sql``}
      ${unitId ? sql`AND i.unit_id = ${unitId}` : sql``}
      ${operationId ? sql`AND i.operation_id = ${operationId}` : sql``}
      ${id ? sql`AND i.id = ${id}` : sql``}
      ${state ? sql`AND i.state = ${state}` : sql``}
      ${kind ? sql`AND i.kind = ${kind}` : sql``}
      ${before ? sql`AND i.id < ${before}` : sql``}
    ORDER BY ${newest ? sql`` : sql`(i.status = 'closed'),`} i.id DESC LIMIT ${limit}`
}

export async function incidentLog(incidentId: number): Promise<LogEntry[]> {
  return sql<LogEntry[]>`
    SELECT l.id, u.name, l.action, l.detail, coalesce(l.done_at, l.at) AS at
    FROM audit_log l JOIN users u ON u.id = l.user_id WHERE l.incident_id = ${incidentId} ORDER BY l.id`
}

export async function listUnits(): Promise<Unit[]> {
  const units = await sql<(Unit & { flight: FlightTimes | null })[]>`
  SELECT u.id, u.name, u.agency, u.kind, u.lat, u.lng, u.seen_at AS "seenAt", u.practice, u.operation_id AS "operationId",
         (SELECT i.reference FROM incidents i
          WHERE i.unit_id = u.id AND i.status <> 'closed' AND i.archived_at IS NULL LIMIT 1) AS incident,
         (SELECT json_build_object('launchedAt', f.launched_at, 'arrivesAt', f.arrives_at, 'turnsAt', f.turns_at, 'landsAt', f.lands_at, 'battery', f.battery,
            'from', json_build_object('lat', f.from_lat, 'lng', f.from_lng), 'to', json_build_object('lat', f.to_lat, 'lng', f.to_lng))
          FROM flights f WHERE f.unit_id = u.id AND f.lands_at > now() ORDER BY f.id DESC LIMIT 1) AS flight
  FROM units u ORDER BY u.agency, u.name`
  return units.map(({ flight, ...u }) => (flight ? { ...u, ...where(flight, Date.now()).at, incident: 'In the air' } : u))
}

/** One line in the log, saved together with the change it describes: both, or neither. */
type LogLine = { alertId?: number; incidentId?: number; operationId?: number; detail?: string | null; doneAt?: Date; tapKey?: string }
export async function log(tx: TransactionSql, userId: number, action: string, line: LogLine = {}) {
  await tx`
    INSERT INTO audit_log (user_id, action, alert_id, incident_id, operation_id, detail, done_at, tap_key)
    VALUES (${userId}, ${action}, ${line.alertId ?? null}, ${line.incidentId ?? null}, ${line.operationId ?? null}, ${line.detail ?? null},
            ${line.doneAt ?? null}, ${line.tapKey ?? null})`
}

/** "WHERE state = 'pending'" is the lock. If two people click at once, only the first finds a row. */
export async function confirmAlert(alertId: number, userId: number): Promise<{ id: number; reference: string } | null> {
  return sql.begin(async (tx) => {
    const [alert] = await tx<{ lat: number | null; lng: number | null; practice: boolean }[]>`
      UPDATE alerts a SET state = 'confirmed', reviewed_by = ${userId}, reviewed_at = now()
      FROM cameras c WHERE c.id = a.camera_id AND a.id = ${alertId} AND a.state = 'pending'
      RETURNING c.lat, c.lng, c.practice`
    if (!alert) return null
    const { state, lga } = alert.lat !== null ? placeOf({ lat: alert.lat, lng: alert.lng! }) : { state: null, lga: null }
    const [incident] = await tx<{ id: number; reference: string }[]>`
      INSERT INTO incidents (alert_id, priority, lat, lng, state, lga, practice)
      VALUES (${alertId}, 'high', ${alert.lat}, ${alert.lng}, ${state}, ${lga}, ${alert.practice}) RETURNING id, reference`
    await log(tx, userId, 'confirmed', { alertId, incidentId: incident.id })
    return incident
  })
}

export async function dismissAlert(alertId: number, userId: number): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [alert] = await tx`
      UPDATE alerts SET state = 'dismissed', reviewed_by = ${userId}, reviewed_at = now()
      WHERE id = ${alertId} AND state = 'pending' RETURNING id`
    if (!alert) return false
    await log(tx, userId, 'dismissed', { alertId })
    return true
  })
}

type NewIncident = {
  source: Exclude<Source, 'camera'>; kind: Kind; priority: Priority; summary: string; practice: boolean
  state: string | null; lga: string | null; lat: number | null; lng: number | null; vehicleId?: number
}
export async function openIncident(tx: TransactionSql, n: NewIncident, userId: number) {
  const [incident] = await tx<{ id: number; reference: string }[]>`
    INSERT INTO incidents (source, kind, priority, summary, practice, state, lga, lat, lng, vehicle_id)
    VALUES (${n.source}, ${n.kind}, ${n.priority}, ${n.summary}, ${n.practice}, ${n.state}, ${n.lga}, ${n.lat}, ${n.lng},
            ${n.vehicleId ?? null})
    RETURNING id, reference`
  await log(tx, userId, 'opened', { incidentId: incident.id, detail: n.source })
  return incident
}

type Move = {
  id: number; from: Status; to: Status; outcome?: string | null; unitId?: string | null
  onlyUnit?: string; detail?: string; doneAt?: Date; tapKey?: string
}
export async function moveIncident(m: Move, userId: number): Promise<boolean> {
  if (!canMove(m.from, m.to)) return false
  return sql.begin(async (tx) => {
    let unit: string | null = null
    if (m.to === 'dispatched') {
      // Lock the unit first, so two commanders can't send it to two places at the same moment.
      const [free] = await tx<{ name: string }[]>`SELECT name FROM units WHERE id = ${m.unitId ?? ''} AND kind <> 'drone' FOR UPDATE` // drones are sent from their own page
      if (!free) return false
      const [busy] = await tx`
        SELECT 1 FROM incidents WHERE unit_id = ${m.unitId!} AND status <> 'closed' AND archived_at IS NULL`
      if (busy) return false
      unit = free.name
    }
    const [incident] = await tx`
      UPDATE incidents SET status = ${m.to}, outcome = ${m.outcome ?? null}
        ${m.to === 'dispatched' ? tx`, unit_id = ${m.unitId!}` : tx``}
      WHERE id = ${m.id} AND status = ${m.from} AND archived_at IS NULL
        ${m.onlyUnit ? tx`AND unit_id = ${m.onlyUnit}` : tx``}
      RETURNING id`
    if (!incident) return false
    await log(tx, userId, m.to, {
      incidentId: m.id, detail: m.outcome ?? unit ?? m.detail ?? null, doneAt: m.doneAt, tapKey: m.tapKey,
    })
    return true
  })
}

export async function saveZone(cameraId: string, zone: Point[], userId: number) {
  await sql.begin(async (tx) => {
    await tx`UPDATE cameras SET zone = ${tx.json(zone)} WHERE id = ${cameraId}`
    await log(tx, userId, 'changed zone', { detail: cameraId })
  })
}

export async function placeCamera(cameraId: string, lat: number, lng: number, userId: number) {
  await sql.begin(async (tx) => {
    await tx`UPDATE cameras SET lat = ${lat}, lng = ${lng} WHERE id = ${cameraId}`
    await log(tx, userId, 'placed camera', { detail: `${cameraId} at ${lat.toFixed(5)}, ${lng.toFixed(5)}` })
  })
}

/** Starting an exercise clears what the last one left behind. Archived, not deleted. */
export async function clearPractice(userId: number, onlyExercise: boolean): Promise<number> {
  return sql.begin(async (tx) => {
    const cleared = await tx`
      UPDATE incidents i SET archived_at = now()
      WHERE i.practice AND i.archived_at IS NULL AND i.status <> 'closed'
        ${onlyExercise ? tx`AND (i.alert_id IN (SELECT id FROM alerts WHERE camera_id = 'exercise') OR i.summary = 'Person in the yard. The camera missed them.')` : tx``}
      RETURNING i.id`
    const alerts = await tx`
      UPDATE alerts SET state = 'dismissed', reviewed_by = ${userId}, reviewed_at = now()
      WHERE camera_id = 'exercise' AND state = 'pending' RETURNING id`
    if (!onlyExercise) await tx`UPDATE tips SET status = 'dismissed' WHERE feed AND status IN ('new', 'verified')`
    if (cleared.length + alerts.length) await log(tx, userId, 'cleared practice', { detail: `${cleared.length} incidents` })
    return cleared.length
  })
}
