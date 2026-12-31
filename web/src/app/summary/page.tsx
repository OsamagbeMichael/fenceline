import type { Metadata } from 'next'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { briefing } from '@/lib/briefing'
import { sql } from '@/lib/db'
import { listIncidents, listUnits } from '@/lib/incidents'
import { STATES } from '@/lib/places'
import { minutes } from '@/lib/timeline'
import { KIND_TEXT, STATUS_TEXT } from '@/lib/workflow'
import { ReadAloud } from './ReadAloud'

export const metadata: Metadata = { title: 'Summary for leaders, Fenceline' }

export default async function SummaryPage() {
  const user = await requireCan('view')
  const [incidents, units, [waiting], [week]] = await Promise.all([
    listIncidents({ openOnly: true, limit: 500 }), listUnits(),
    sql<{ alerts: number; tips: number }[]>`SELECT (SELECT count(*)::int FROM alerts WHERE state = 'pending') AS alerts, (SELECT count(*)::int FROM tips WHERE status = 'new') AS tips`,
    sql<{ now: number; before: number; typical: number | null; measured: number }[]>`
      SELECT count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS now,
             count(*) FILTER (WHERE created_at BETWEEN now() - interval '14 days' AND now() - interval '7 days')::int AS before,
             (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM coalesce(l.done_at, l.at) - coalesce(a.created_at, i.created_at)))
              FROM audit_log l JOIN incidents i ON i.id = l.incident_id LEFT JOIN alerts a ON a.id = i.alert_id WHERE l.action = 'arrived' AND l.detail IS DISTINCT FROM 'Practice unit')::float AS typical,
             (SELECT count(*)::int FROM audit_log WHERE action = 'arrived' AND detail IS DISTINCT FROM 'Practice unit') AS measured
      FROM incidents WHERE NOT feed`,
  ])
  const { text } = briefing({ incidents, ...waiting, freeUnits: units.filter((u) => !u.incident && u.kind !== 'drone').length })
  const name = (code: string | null) => STATES().find((s) => s.code === code)?.name ?? 'Place not set'
  const change = week.now - week.before
  const lines = [
    text,
    `${week.now} incidents opened in the last 7 days, ${change === 0 ? 'the same as' : `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than`} the week before.`,
    ...(week.typical === null ? [] : [`Half of all units arrived within ${minutes(week.typical)} (${week.measured} measured).`]),
  ]
  const high = incidents.filter((i) => i.priority === 'high').slice(0, 6)
  return (
    <>
      <Header user={user} here="/summary" />
      <main className="mx-auto max-w-3xl px-4 pb-10 sm:px-6">
        <p className="text-quiet">{new Date().toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Africa/Lagos' })}. Practice data.</p>
        <h1 className="sr-only">Summary for leaders</h1>
        <div className="mt-3 grid gap-3 text-2xl leading-snug font-semibold">{lines.map((l) => <p key={l}>{l}</p>)}</div>
        <ReadAloud text={lines.join(' ')} />
        {high.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-semibold">High priority now</h2>
            <ul className="mt-1">
              {high.map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-x-4 py-1.5"><span><strong>{KIND_TEXT[i.kind]}</strong>, {[i.lga, name(i.state)].filter(Boolean).join(', ')}</span><span className="text-quiet">{STATUS_TEXT[i.status]}</span></li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-6 text-quiet">Counted from the records by fixed rules. No AI wrote this page.</p>
        <Rollout />
      </main>
    </>
  )
}

const STAGES: [string, string, string][] = [
  ['One site', 'One camera with lights or a thermal lens, watched by trained operators.', 'It has been measured on the site’s own video by day, at night and in rain, and operators accept the number of false alerts.'],
  ['One state', 'Officers’ phones, public reports and units from every local government area.', 'Units arrive sooner than they did before. That means timing them for a month before it starts.'],
  ['Neighbouring states', 'Vehicle handovers and joint operations across a border.', 'Both states have signed what they share and for how long, and a lawyer has checked it against the Nigeria Data Protection Act 2023.'],
  ['Every state', 'Each state keeps its own data and shares only the cases it chooses.', 'Every three months, people outside the project review missed intruders, false alerts and misuse.'],
]
/** A proposal, so it says so. Each stage has a test to pass, or the next one doesn't start. */
function Rollout() {
  return (
    <section className="mt-10 break-inside-avoid">
      <h2 className="text-2xl font-semibold">Proposed rollout</h2>
      <p className="text-quiet">Nothing here has started. Each stage must pass its test before the next begins.</p>
      <ol className="mt-4 grid gap-5">
        {STAGES.map(([name, what, test], i) => (
          <li key={name} className="grid gap-x-6 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <h3 className="text-lg font-semibold">{i + 1}. {name}</h3>
            <div><p>{what}</p><p className="mt-1"><strong>{i < 3 ? 'Move on when: ' : 'Keep going while: '}</strong>{test[0].toLowerCase() + test.slice(1)}</p></div>
          </li>
        ))}
      </ol>
    </section>
  )
}
