import 'server-only'
import { sql } from './db'
import { crossing } from './geo'
import { log, openIncident } from './incidents'
import { placeOf, stateAt } from './places'
import type { Sighting, Vehicle } from './types'

type Row = Omit<Vehicle, 'crossing'>
export async function listVehicles(): Promise<Vehicle[]> {
  // Past its end date, a vehicle drops off the list by itself.
  const rows = await sql<Row[]>`
    SELECT v.id, v.plate, v.description, v.reason, v.expires_at AS "expiresAt", v.practice,
      coalesce((SELECT json_agg(json_build_object('place', s.place, 'lat', s.lat, 'lng', s.lng, 'seenAt', s.seen_at) ORDER BY s.id)
                FROM sightings s WHERE s.vehicle_id = v.id), '[]') AS sightings,
      coalesce((SELECT json_agg(json_build_object('id', h.id, 'from', h.from_state, 'to', h.to_state, 'status', h.status) ORDER BY h.id)
                FROM handovers h WHERE h.vehicle_id = v.id), '[]') AS handovers
    FROM vehicles v WHERE v.expires_at > now() ORDER BY v.id`
  return rows.map((v) => ({ ...v, crossing: headingFor(v.sightings) }))
}
const headingFor = (seen: Sighting[]) => (seen.length < 2 ? null : crossing(seen.at(-2)!, seen.at(-1)!, stateAt))

export async function recordSighting(vehicleId: number, at: { place: string; lat: number; lng: number }, userId: number) {
  const where = placeOf(at)
  if (!where.state) return false
  return sql.begin(async (tx) => {
    const [vehicle] = await tx<{ plate: string; reason: string; practice: boolean }[]>`
      SELECT plate, reason, practice FROM vehicles WHERE id = ${vehicleId} AND expires_at > now() FOR UPDATE`
    if (!vehicle) return false
    await tx`INSERT INTO sightings (vehicle_id, place, lat, lng) VALUES (${vehicleId}, ${at.place}, ${at.lat}, ${at.lng})`
    const [open] = await tx<{ id: number }[]>`
      UPDATE incidents SET lat = ${at.lat}, lng = ${at.lng}, state = ${where.state}, lga = ${where.lga}
      WHERE vehicle_id = ${vehicleId} AND status <> 'closed' AND archived_at IS NULL RETURNING id`
    if (!open) {
      await openIncident(tx, {
        source: 'vehicle', kind: 'vehicle', priority: 'high', practice: vehicle.practice, vehicleId,
        summary: `${vehicle.plate} seen at ${at.place}. ${vehicle.reason}`, ...where, lat: at.lat, lng: at.lng,
      }, userId)
    }
    await log(tx, userId, 'saw vehicle', { incidentId: open?.id, detail: `${vehicle.plate} at ${at.place}` })
    return true
  })
}

/** Clears an earlier practice run, so the same chase can be shown again. Real sightings are never touched. */
export async function resetPracticeVehicle(vehicleId: number) {
  await sql.begin(async (tx) => {
    const [vehicle] = await tx`SELECT id FROM vehicles WHERE id = ${vehicleId} AND practice FOR UPDATE`
    if (!vehicle) return
    await tx`DELETE FROM sightings WHERE vehicle_id = ${vehicleId}`
    await tx`DELETE FROM handovers WHERE vehicle_id = ${vehicleId}`
    await tx`UPDATE incidents SET archived_at = now() WHERE vehicle_id = ${vehicleId} AND status <> 'closed' AND archived_at IS NULL`
  })
}

/** Works out the crossing again on the server, so a page can't ask for a handover that wasn't suggested. */
export async function approveHandover(vehicleId: number, userId: number): Promise<boolean> {
  const vehicle = (await listVehicles()).find((v) => v.id === vehicleId)
  if (!vehicle?.crossing) return false
  const { from, to } = vehicle.crossing
  return sql.begin(async (tx) => {
    const [added] = await tx`
      INSERT INTO handovers (vehicle_id, from_state, to_state) VALUES (${vehicleId}, ${from}, ${to}) ON CONFLICT DO NOTHING RETURNING id`
    if (!added) return false
    await log(tx, userId, 'approved handover', { detail: `${vehicle.plate}, ${from} to ${to}` })
    return true
  })
}

export async function acceptHandover(id: number, userId: number): Promise<boolean> {
  return sql.begin(async (tx) => {
    const [row] = await tx<{ detail: string }[]>`
      UPDATE handovers h SET status = 'accepted', accepted_at = now() FROM vehicles v
      WHERE v.id = h.vehicle_id AND h.id = ${id} AND h.status = 'approved'
      RETURNING v.plate || ', ' || h.from_state || ' to ' || h.to_state AS detail`
    if (!row) return false
    await log(tx, userId, 'accepted handover', { detail: row.detail })
    return true
  })
}
