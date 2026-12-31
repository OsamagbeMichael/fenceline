import type { Metadata } from 'next'
import Link from 'next/link'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { areaOutlook, ENOUGH, outlook } from '@/lib/outlook'
import { patterns } from '@/lib/patterns'
import { isState, STATES } from '@/lib/places'
import { KIND_TEXT } from '@/lib/workflow'
import { StatePicker } from './StatePicker'

export const metadata: Metadata = { title: 'Patterns, Fenceline' }

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const BLOCKS = ['00', '03', '06', '09', '12', '15', '18', '21']
const SHADES = ['#e9eeee', '#c3d5d9', '#8fb3bc', '#548694', '#1b4b59']

export default async function PatternsPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  const user = await requireCan('view')
  const { state: asked } = await searchParams
  const state = asked && isState(asked) ? asked : null
  const states = STATES().sort((a, b) => a.name.localeCompare(b.name))
  const name = (code: string) => states.find((s) => s.code === code)?.name ?? code
  const { areas, places, grid, kinds, daily, total, today } = await patterns(state)
  const at = (day: number, block: number) => grid.find((g) => g.day === day && g.block === block)?.n ?? 0
  const most = Math.max(1, ...grid.map((g) => g.n))
  const busiest = grid.toSorted((a, b) => b.n - a.n)[0]
  const next = outlook(daily)
  const top = Math.max(1, ...daily, ...next)
  const local = areas.map((a) => ({ ...a, days: areaOutlook(a.n, next)! })).filter((a) => a.days)
  const peak = Math.max(0.01, ...local.flatMap((a) => a.days))
  const dayLabel = (offset: number) =>
    new Date(today + offset * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' })

  const weekday = (offset: number) =>
    new Date(today + offset * 864e5).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'Africa/Lagos' })

  return (
    <>
      <Header user={user} here="/patterns" />
      <main className="px-4 pb-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">
              {busiest ? `Busiest: ${DAYS[busiest.day]}, ${BLOCKS[busiest.block]}:00 to ${String((busiest.block * 3 + 3) % 24).padStart(2, '0')}:00` : 'Nothing recorded in the last 28 days'}
            </h1>
            <p className="text-quiet">{total} incidents in the last 28 days{state ? ` in ${name(state)}` : ''}. Practice data.</p>
          </div>
          <StatePicker states={states.map(({ code, name }) => ({ code, name }))} state={state} />
        </div>

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section aria-labelledby="when">
            <h2 id="when" className="text-lg font-semibold">When</h2>
            <table className="mt-2 w-full table-fixed border-separate border-spacing-0.5 text-center text-sm tabular-nums">
              <thead>
                <tr><th className="w-10"><span className="sr-only">Day</span></th>{BLOCKS.map((b) => <th key={b} scope="col" className="font-normal text-quiet">{b}:00</th>)}</tr>
              </thead>
              <tbody>
                {DAYS.map((day, d) => (
                  <tr key={day}>
                    <th scope="row" className="text-left font-normal text-quiet">{day}</th>
                    {BLOCKS.map((b, i) => {
                      const n = at(d, i)
                      const level = n === 0 ? 0 : Math.ceil((n / most) * 4)
                      return <td key={b} className="h-10" style={{ background: SHADES[level], color: level > 2 ? '#fff' : '#1b1d1a' }}>{n || ''}</td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <Bars title={state ? 'Local government areas' : 'States'} rows={places.map((p) => ({ label: state ? p.name : name(p.name), n: p.n, href: state ? undefined : `/patterns?state=${p.state}` }))} />
          <section aria-labelledby="days">
            <h2 id="days" className="text-lg font-semibold">Each day, and what to plan for</h2>
            <div className="mt-3 flex h-44 items-end gap-0.5" role="img" aria-label={`Incidents each day for 28 days, then the usual number for the next 7 days: ${next.map((n) => n.toFixed(1)).join(', ')}`}>
              {daily.map((n, i) => <span key={i} title={`${dayLabel(i - 27)}: ${n}`} className="flex-1 bg-[#548694]" style={{ height: `${(n / top) * 100}%`, minHeight: 2 }} />)}
              <span className="w-2" />
              {next.map((n, i) => <span key={i} title={`${dayLabel(i + 1)}: usually ${n.toFixed(1)}`} className="flex-1 border-2 border-b-0 border-dashed border-[#548694]" style={{ height: `${(n / top) * 100}%`, minHeight: 2 }} />)}
            </div>
            <div className="mt-1 flex text-sm text-quiet"><span className="grow-28 basis-0">{dayLabel(-27)}</span><span className="-ml-10 w-10 text-right">Today</span><span className="grow-7 basis-0 text-right">{dayLabel(7)}</span></div>
            <p className="mt-2 text-quiet">Dashed bars are the average for that weekday over 4 weeks. Use them to plan shifts. They can’t predict what anyone will do.</p>
          </section>
          <Bars title="Type" rows={kinds.map((k) => ({ label: KIND_TEXT[k.kind], n: k.n }))} />
        </div>

        <section aria-labelledby="areas" className="mt-8">
          <h2 id="areas" className="text-lg font-semibold">Next 7 days by local government area</h2>
          {local.length === 0 ? <p className="mt-1 text-quiet">No area here had {ENOUGH} incidents in 28 days. That’s too few to plan from.</p> : (
            <>
              <p className="text-quiet">Incidents to plan for each day. Areas with fewer than {ENOUGH} in 28 days are left out.</p>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-xl border-separate border-spacing-0.5 text-center tabular-nums">
                  <thead>
                    <tr>
                      <th scope="col" className="w-52 text-left font-normal text-quiet">Area</th>
                      {next.map((_, i) => <th key={i} scope="col" className="text-sm font-normal text-quiet">{weekday(i + 1)}</th>)}
                      <th scope="col" className="text-sm font-normal text-quiet">Week</th>
                    </tr>
                  </thead>
                  <tbody>
                    {local.map((a) => (
                      <tr key={a.state + a.name}>
                        <th scope="row" className="text-left font-normal">{a.name}{!state && <span className="text-quiet">, {name(a.state)}</span>}</th>
                        {a.days.map((n, i) => {
                          const level = Math.ceil((n / peak) * 4)
                          return <td key={i} className="h-10" style={{ background: SHADES[level], color: level > 2 ? '#fff' : '#1b1d1a' }}>{n.toFixed(1)}</td>
                        })}
                        <td className="font-semibold">{(a.n / 4).toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-quiet">Each area’s usual week, spread over the days the way all the incidents above are spread.</p>
            </>
          )}
        </section>
      </main>
    </>
  )
}

function Bars({ title, rows }: { title: string; rows: { label: string; n: number; href?: string }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.n))
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      {rows.length === 0 && <p className="mt-2 text-quiet">Nothing recorded.</p>}
      <ul className="mt-2 grid gap-1.5">
        {rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[9rem_minmax(0,1fr)_2.5rem] items-center gap-3">
            {r.href ? <Link href={r.href} className="truncate underline decoration-line underline-offset-4">{r.label}</Link> : <span className="truncate" title={r.label}>{r.label}</span>}
            <span className="h-5 bg-[#548694]" style={{ width: `${(r.n / top) * 100}%` }} />
            <span className="text-right tabular-nums">{r.n}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
