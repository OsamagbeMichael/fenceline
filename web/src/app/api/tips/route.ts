import { userWho } from '@/lib/auth'
import { listTips } from '@/lib/reports'

export async function GET() {
  if (!(await userWho('tips'))) return new Response(null, { status: 401 })
  return Response.json(await listTips())
}
