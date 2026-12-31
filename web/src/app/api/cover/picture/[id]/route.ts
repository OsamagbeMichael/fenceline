import { userWho } from '@/lib/auth'
import { sql } from '@/lib/db'

/** The guard's post when an alarm started. Only for the people who are called, not for other guards. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await userWho('cover'))) return new Response(null, { status: 401 })
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id < 1 || id >= 2 ** 31) return new Response(null, { status: 404 })
  const [row] = await sql<{ picture: Uint8Array<ArrayBuffer> }[]>`SELECT picture FROM alarms WHERE id = ${id} AND picture IS NOT NULL`
  if (!row) return new Response(null, { status: 404 })
  return new Response(row.picture, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } })
}
