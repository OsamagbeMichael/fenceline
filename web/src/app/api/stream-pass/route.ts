import { userWho } from '@/lib/auth'
import { makePass } from '@/lib/stream-pass'

export async function GET() {
  if (!(await userWho('watch'))) return new Response(null, { status: 401 })
  return Response.json({ url: process.env.STREAM_URL, pass: makePass(process.env.STREAM_SECRET!) })
}
