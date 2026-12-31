import { currentUser } from '@/lib/auth'
import { sql } from '@/lib/db'
import { can } from '@/lib/permissions'

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return new Response(null, { status: 401 })
  const id = Number((await params).id)
  if (!Number.isInteger(id) || id < 1 || id >= 2 ** 31) return new Response(null, { status: 404 })
  // Pictures of people go to those who watch the cameras, and to the officer sent to that incident. Nobody else.
  const [row] = await sql<{ snapshot: Uint8Array<ArrayBuffer> }[]>`
    SELECT a.snapshot FROM alerts a LEFT JOIN incidents i ON i.alert_id = a.id
    WHERE a.id = ${id} AND (${can(user.role, 'watch')} OR (${user.role === 'officer'} AND i.unit_id = ${user.unitId}))`
  if (!row) return new Response(null, { status: 404 })
  return new Response(row.snapshot, {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' },
  })
}
