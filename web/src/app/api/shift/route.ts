import { userWho } from '@/lib/auth'
import { myShift } from '@/lib/cover'
import { patrolNow } from '@/lib/guard'

export async function GET() {
  const user = await userWho('review')
  if (!user) return new Response(null, { status: 401 })
  const shift = await myShift(user.id)
  return Response.json({ shift, patrol: shift && await patrolNow() })
}
