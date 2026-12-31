import { userWho } from '@/lib/auth'
import { csvResponse } from '@/lib/export'
import { dots, listEvents, readFilter } from '@/lib/history'
import { CREDIT } from '@/lib/history-text'

/** Dots for the map, or the whole list as a spreadsheet. */
export async function GET(request: Request) {
  if (!(await userWho('view'))) return new Response(null, { status: 401 })
  const params = Object.fromEntries(new URL(request.url).searchParams)
  const f = readFilter(params)
  if (params.format === 'csv') return csvResponse((await listEvents(f, 50_000)).map((e) => ({ ...e, credit: CREDIT })), 'nigeria-events')
  return Response.json((await dots(f)).map((d) => [d.lng, d.lat, d.deaths]))
}
