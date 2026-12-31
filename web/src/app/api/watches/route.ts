import { userWho } from '@/lib/auth'
import { myWatches, pastYear } from '@/lib/watches'

export async function GET(request: Request) {
  const user = await userWho('view')
  if (!user) return new Response(null, { status: 401 })
  const watches = await myWatches(user.id)
  const chosen = watches.find((w) => w.id === Number(new URL(request.url).searchParams.get('id')))
  return Response.json({ watches, past: chosen ? await pastYear(chosen) : null })
}
