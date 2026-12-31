import { userWho } from '@/lib/auth'
import { sql } from '@/lib/db'
import { listIncidents, listUnits } from '@/lib/incidents'
import { listOperations } from '@/lib/operations'

export async function GET() {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  const [units, incidents, requests, operations, messages] = await Promise.all([
    listUnits(),
    listIncidents({ openOnly: true, limit: 50 }),
    sql`SELECT r.id, r.agency, r.status, r.created_at AS "createdAt", i.reference FROM support_requests r
        LEFT JOIN incidents i ON i.id = r.incident_id ORDER BY (r.status = 'agreed'), r.id DESC LIMIT 12`,
    listOperations(),
    sql`SELECT m.id, m.agency, m.body, m.created_at AS "createdAt", u.name FROM messages m JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 30`,
  ])
  return Response.json({
    units, requests, operations, messages: messages.toReversed(),
    incidents: incidents.map(({ id, reference, kind }) => ({ id, reference, kind })),
  })
}
