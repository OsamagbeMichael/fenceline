import { userWho } from '@/lib/auth'
import { shiftsSince } from '@/lib/cover'
import { csvResponse } from '@/lib/export'

const at = (iso: string | null) => iso && new Date(iso).toLocaleString('sv-SE', { timeZone: 'Africa/Lagos' })

/** One line for each shift. ?night=2026-12-29 for one night, or nothing for the last 30. */
export async function GET(request: Request) {
  if (!(await userWho('cover'))) return new Response(null, { status: 401 })
  const night = new URL(request.url).searchParams.get('night')
  if (night !== null && !/^\d{4}-\d{2}-\d{2}$/.test(night)) return Response.json({ error: 'Write the night like 2026-12-29.' }, { status: 400 })
  const shifts = await shiftsSince(night)
  if (!shifts.length) return new Response('No shifts in that time.', { status: 404 })
  return csvResponse(shifts.map((h) => ({
    guard: h.guard, post: h.post, started: at(h.startedAt), ended: at(h.endedAt), 'at post %': h.present === null ? null : Math.round(h.present * 100),
    'awake checks': h.asked, 'answered in time': h.answered, 'still or away alarms': h.woken, 'average seconds to respond': h.wakeSeconds === null ? null : Math.round(h.wakeSeconds),
    patrols: h.rounds, 'patrols finished': h.roundsDone, 'patrols the camera missed': h.roundsUnseen, 'break minutes': h.breakMinutes,
  })), `guard-report-${night ?? '30-nights'}`)
}
