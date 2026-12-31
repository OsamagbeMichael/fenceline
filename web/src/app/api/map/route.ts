import { userWho } from '@/lib/auth'
import { listCameras, listIncidents, listUnits } from '@/lib/incidents'

export async function GET() {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  const [incidents, units, cameras] = await Promise.all([listIncidents({ openOnly: true, limit: 500 }), listUnits(), listCameras()])
  return Response.json({ incidents, units, cameras })
}
