import { z } from 'zod'
import { currentUser } from '@/lib/auth'
import { sql } from '@/lib/db'
import { listIncidents, moveIncident } from '@/lib/incidents'
import { isPractice, PRACTICE_SITE } from '@/lib/practice'
import { OUTCOMES } from '@/lib/workflow'

async function officer() {
  const user = await currentUser()
  return user?.role === 'officer' && user.unitId ? { ...user, unitId: user.unitId } : null
}

export async function GET() {
  const user = await officer()
  if (!user) return new Response(null, { status: 401 })
  const [incidents, [unit]] = await Promise.all([
    listIncidents({ unitId: user.unitId, limit: 10 }),
    sql<{ name: string }[]>`SELECT name FROM units WHERE id = ${user.unitId}`,
  ])
  return Response.json({ unit: unit.name, incidents })
}

const body = z.discriminatedUnion('to', [
  z.object({ to: z.literal('arrived'), key: z.uuid(), id: z.number().int().positive().max(2 ** 31 - 1), doneAt: z.iso.datetime() }),
  z.object({ to: z.literal('closed'), key: z.uuid(), id: z.number().int().positive().max(2 ** 31 - 1), doneAt: z.iso.datetime(), outcome: z.enum(OUTCOMES) }),
  z.object({ to: z.literal('position'), lat: z.number().min(4).max(14.2), lng: z.number().min(2.5).max(15) }),
])

/** Always says "saved" or "refused" in words. "saved" includes saved already. After "refused" the phone stops trying. */
export async function POST(request: Request) {
  const user = await officer()
  if (!user) return new Response(null, { status: 401 })
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ answer: 'refused' }, { status: 400 })
  const tap = parsed.data
  if (tap.to === 'position') {
    const at = isPractice() ? PRACTICE_SITE : tap // visitors to the practice site can see units, so never show where one really is
    await sql`UPDATE units SET lat = ${at.lat}, lng = ${at.lng}, seen_at = now() WHERE id = ${user.unitId}`
    return Response.json({ answer: 'saved' })
  }
  const already = async () => (await sql`SELECT 1 FROM audit_log WHERE tap_key = ${tap.key} AND user_id = ${user.id}`).length > 0
  if (await already()) return Response.json({ answer: 'saved' })
  // The phone says when it happened. Never in the future, and never more than a day back.
  const doneAt = new Date(Math.min(Date.now(), Math.max(Date.now() - 864e5, Date.parse(tap.doneAt))))
  const saved = await moveIncident({
    id: tap.id, from: tap.to === 'arrived' ? 'dispatched' : 'arrived', to: tap.to, onlyUnit: user.unitId, doneAt, tapKey: tap.key,
    outcome: tap.to === 'closed' ? tap.outcome : null,
  }, user.id)
  return saved || (await already()) ? Response.json({ answer: 'saved' }) : Response.json({ answer: 'refused' }, { status: 409 })
}
