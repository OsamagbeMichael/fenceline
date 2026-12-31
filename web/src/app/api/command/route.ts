import { userWho } from '@/lib/auth'
import { briefing } from '@/lib/briefing'
import { sql } from '@/lib/db'
import { joinedTips } from '@/lib/reports'
import { incidentLog, listIncidents, listUnits } from '@/lib/incidents'

export async function GET(request: Request) {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  const asked = Number(new URL(request.url).searchParams.get('id'))
  const id = Number.isInteger(asked) && asked > 0 && asked < 2 ** 31 ? asked : 0
  const [incidents, log, tips, units, [waiting]] = await Promise.all([
    listIncidents(), id ? incidentLog(id) : [], id ? joinedTips(id) : [], listUnits(),
    sql<{ alerts: number; tips: number }[]>`
      SELECT (SELECT count(*)::int FROM alerts WHERE state = 'pending') AS alerts,
             (SELECT count(*)::int FROM tips WHERE status = 'new') AS tips`,
  ])
  // An older incident, opened from the map, may be past the end of the list.
  if (id && !incidents.some((i) => i.id === id)) incidents.push(...(await listIncidents({ id })))
  return Response.json({
    incidents, log, tips, units, briefing: briefing({ incidents, ...waiting, freeUnits: units.filter((u) => !u.incident && u.kind !== 'drone').length }),
  })
}
