import { userWho } from '@/lib/auth'
import { getFlight, listDrones, listFlights, listTargets } from '@/lib/drones'

export async function GET(request: Request) {
  if (!(await userWho('dispatch'))) return new Response(null, { status: 401 })
  const query = new URL(request.url).searchParams
  const past = Math.min(200, Math.max(6, Math.floor(Number(query.get('past'))) || 6))
  const asked = Number(query.get('flight'))
  const id = Number.isInteger(asked) && asked > 0 && asked < 2 ** 31 ? asked : 0
  const [drones, targets, flights] = await Promise.all([listDrones(), listTargets(), listFlights(past + 1)])
  // An older flight, opened from its address, may be past the end of the list.
  const older = id && !flights.some((f) => f.id === id) ? await getFlight(id) : null
  return Response.json({ drones, targets, flights: older ? [...flights, older] : flights, now: new Date() })
}
