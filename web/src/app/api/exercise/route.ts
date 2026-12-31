import { userWho } from '@/lib/auth'
import { sql } from '@/lib/db'
import { incidentLog, listIncidents, listUnits } from '@/lib/incidents'

/** What has happened since this run began. `after` is the last practice alert from before it. */
export async function GET(request: Request) {
  if (!(await userWho('dispatch'))) return new Response(null, { status: 401 })
  const query = new URL(request.url).searchParams
  const number = (name: string) => {
    const n = Number(query.get(name))
    return Number.isInteger(n) && n >= 0 && n < 2 ** 31 ? n : 0
  }
  const [alert] = await sql<{ id: number; state: string; createdAt: string; incidentId: number | null }[]>`
    SELECT a.id, a.state, a.created_at AS "createdAt", i.id AS "incidentId"
    FROM alerts a LEFT JOIN incidents i ON i.alert_id = a.id
    WHERE a.camera_id = 'exercise' AND a.id > ${number('after')} ORDER BY a.id LIMIT 1`
  const incidentId = number('incident') || alert?.incidentId
  // Units first: a unit that was free a moment ago and is now sent is fine, the other way round names the wrong one.
  const units = await listUnits()
  const [incident] = incidentId ? await listIncidents({ id: incidentId }) : []
  return Response.json({
    alert: alert ?? null, incident: incident ?? null, log: incident ? await incidentLog(incident.id) : [],
    units, now: new Date(),
  })
}
