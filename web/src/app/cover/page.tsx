import type { Metadata } from 'next'
import Link from 'next/link'
import { GuardDemo } from '@/components/GuardDemo'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { coverSettings, type NightAlarm, nightReport, nights } from '@/lib/cover'
import { listPlaces, type ScoredShift } from '@/lib/guard'
import { lasted } from '@/lib/cover-rules'
import { isPractice } from '@/lib/practice'
import { CoverForm } from './CoverForm'
import { PrintButton } from './PrintButton'

export const metadata: Metadata = { title: 'Night cover, Fenceline' }

const at = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Africa/Lagos' })
const day = (night: string) => new Date(`${night}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
const FIRST = 20

const what = (m: NightAlarm) => ({
  alert: `${m.label?.[0].toUpperCase()}${m.label?.slice(1)} in the zone, ${m.camera}`, camera: `${m.camera} camera was down`,
  awake: `Awake check for ${m.guard}`, still: `${m.guard} stopped moving at ${m.place}`, away: `${m.guard} left ${m.place}`, patrol: 'The patrol wasn’t finished', nobody: 'Nobody was on shift',
})[m.kind]

function ending(m: NightAlarm): string {
  if (m.answeredBy) return `${m.answeredBy} ${m.kind === 'alert' ? `${m.result} it` : 'answered'} after ${lasted(m.took!)}.`
  if (m.endedAt) return m.kind === 'camera' ? `Came back at ${at(m.endedAt)}. Nobody answered.` : m.kind === 'still' ? `Moved again at ${at(m.endedAt)}.` : m.kind === 'away' ? `Came back at ${at(m.endedAt)}.` : m.kind === 'nobody' ? `A guard signed on at ${at(m.endedAt)}.` : 'Nobody answered.'
  return 'Still waiting for an answer.'
}

/** Only what was really checked. A guard with no post on camera has no time at the post. */
const score = (h: ScoredShift): [string, string][] => [
  ...(h.present !== null ? [[`Time at ${h.post}`, `${Math.round(h.present * 100)}%`] as [string, string]] : []),
  ...(h.asked ? [['Awake checks answered in time', `${h.answered} of ${h.asked}`] as [string, string]] : []),
  ...(h.present !== null ? [['Stopped moving or left', h.woken === 0 ? 'Never' : `${h.woken} ${h.woken === 1 ? 'time' : 'times'}`] as [string, string]] : []),
  ...(h.wakeSeconds !== null ? [['Average time to respond', lasted(h.wakeSeconds)] as [string, string]] : []),
  ...(h.rounds ? [['Patrols finished', `${h.roundsDone} of ${h.rounds}${h.roundsUnseen ? `, ${h.roundsUnseen} not on camera` : ''}`] as [string, string]] : []),
  ...(h.breakMinutes ? [['Breaks', `${h.breakMinutes} min`] as [string, string]] : []),
]

export default async function CoverPage({ searchParams }: { searchParams: Promise<{ night?: string; all?: string }> }) {
  const user = await requireCan('cover')
  const { night, all } = await searchParams
  const [list, settings, places] = await Promise.all([nights(), coverSettings(), listPlaces()])
  const chosen = list.includes(night ?? '') ? night! : list[0]
  const report = chosen ? await nightReport(chosen) : null
  const missed = report?.alarms.filter((m) => m.calls.length > 0).length ?? 0
  const shown = report?.alarms.slice(0, all ? undefined : FIRST) ?? []
  return (
    <>
      <Header user={user} here="/cover" />
      <main className="grid grid-cols-[minmax(0,1fr)] gap-10 px-4 pb-10 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section>
          <h1 className="text-2xl font-semibold">
            {!report ? 'No night to report yet' : report.alarms.length === 0 ? 'A quiet night' : missed === 0 ? 'Every alarm was answered in time' : `No guard answered ${missed} of ${report.alarms.length} alarms in time`}
          </h1>
          {isPractice() && <GuardDemo className="mt-3 w-fit print:hidden" />}
          {!report && <p className="mt-3 text-quiet">A report starts when an operator starts a shift on the Cameras page.</p>}
          {report && (
            <>
              <nav aria-label="Nights" className="mt-2 -mx-3 flex overflow-x-auto print:hidden">
                {list.map((n) => <Link key={n} href={`/cover?night=${n}`} aria-current={n === chosen ? 'page' : undefined} className="flex min-h-11 shrink-0 items-center px-3 text-quiet hover:text-ink aria-[current]:text-ink aria-[current]:underline aria-[current]:decoration-hazard aria-[current]:decoration-3 aria-[current]:underline-offset-8">{day(n)}</Link>)}
              </nav>
              <ul className="mt-3 grid gap-6">
                {report.shifts.map((h) => (
                  <li key={h.id}>
                    <h2 className="text-lg font-semibold">{h.guard}, {at(h.startedAt)} to {h.endedAt ? at(h.endedAt) : 'now'}</h2>
                    <dl className="mt-1 grid gap-x-8 sm:grid-cols-2">
                      {score(h).map(([name, value]) => <div key={name} className="flex justify-between gap-3 py-1"><dt>{name}</dt><dd className="text-right font-semibold tabular-nums">{value}</dd></div>)}
                    </dl>
                  </li>
                ))}
              </ul>
              {report.shifts.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3 print:hidden">
                  <a href={`/api/cover/report?night=${chosen}`} className="button button-plain">Download this night</a>
                  <a href="/api/cover/report" className="button button-plain">Download 30 nights</a>
                  <PrintButton />
                </div>
              )}
              <ol className="mt-5 grid gap-3">
                {shown.map((m) => (
                  <li key={m.id} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 rounded-md bg-panel p-4">
                    <time dateTime={m.startedAt} className="tabular-nums">{at(m.startedAt)}</time>
                    <div>
                      <h2 className="font-semibold">{what(m)}</h2>
                      {m.problem && <p>{m.problem}</p>}
                      {m.calls.map((c) => <p key={c.role} className="text-alarm">No answer. {c.role === 'commander' ? 'Commander' : 'Commissioner'} called at {at(c.at)}.</p>)}
                      <p>{ending(m)}</p>
                      {m.pictured && <a href={`/api/cover/picture/${m.id}`} target="_blank" className="inline-flex min-h-11 items-center underline print:hidden">See the picture</a>}
                    </div>
                  </li>
                ))}
              </ol>
              {report.alarms.length > shown.length && <Link href={`/cover?night=${chosen}&all=1`} scroll={false} className="button button-plain mt-3">Show more</Link>}
            </>
          )}
        </section>
        <section className="print:hidden">
          <h2 className="text-2xl font-semibold">Who is called, and when</h2>
          {isPractice() && <p className="text-quiet">Practice: a call rings on their Fenceline page. No real phone rings.</p>}
          <CoverForm settings={settings} hasStops={places.some((p) => p.kind === 'stop')} />
          <Link href="/cover/places" className="mt-6 inline-flex min-h-11 items-center underline">Posts and patrol</Link>
        </section>
      </main>
    </>
  )
}
