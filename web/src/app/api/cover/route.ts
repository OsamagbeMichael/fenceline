import { userWho } from '@/lib/auth'
import { coverSettings, ringing, tickIfDue } from '@/lib/cover'

export async function GET() {
  const user = await userWho('review')
  if (!user) return new Response(null, { status: 401 })
  await tickIfDue().catch((e: Error) => console.error('Night cover can’t run:', e.message))
  const [rings, { commanderAfter }] = await Promise.all([ringing(user), coverSettings()])
  return Response.json({ rings, commanderAfter })
}
