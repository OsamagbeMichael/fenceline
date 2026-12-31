import { userWho } from '@/lib/auth'
import { coverSettings, ringing } from '@/lib/cover'

export async function GET() {
  const user = await userWho('review')
  if (!user) return new Response(null, { status: 401 })
  const [rings, { commanderAfter }] = await Promise.all([ringing(user), coverSettings()])
  return Response.json({ rings, commanderAfter })
}
