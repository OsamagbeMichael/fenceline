import { userWho } from '@/lib/auth'
import { listIncidents, pendingAlerts } from '@/lib/incidents'

export async function GET() {
  if (!(await userWho('watch'))) return new Response(null, { status: 401 })
  const [queue, incidents] = await Promise.all([pendingAlerts(), listIncidents({ limit: 40 })])
  return Response.json({ ...queue, incidents: incidents.filter((i) => i.source === 'camera').slice(0, 4) })
}
