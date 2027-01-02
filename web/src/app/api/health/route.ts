import { coverRuns, tickIfDue } from '@/lib/cover'

/** For an outside service that checks we're alive. If this computer loses power, nothing here can raise the alarm. */
export async function GET() {
  const ok = await tickIfDue().then(coverRuns).catch(() => false)
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
