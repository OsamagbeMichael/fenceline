import { userWho } from '@/lib/auth'
import { listVehicles } from '@/lib/vehicles'

export async function GET() {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  return Response.json(await listVehicles())
}
