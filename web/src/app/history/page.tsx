import type { Metadata } from 'next'
import Form from 'next/form'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { type Filter, groupNames, listEvents, overview, readFilter, type Row, span } from '@/lib/history'
import { died, EVENT_KIND_TEXT, eventText, number } from '@/lib/history-text'
import { lgas, STATES } from '@/lib/places'
import { readQuestion } from '@/lib/question'
import { Filters } from './Filters'
import { HistoryMap } from './HistoryMap'

export const metadata: Metadata = { title: 'History, Fenceline' }

const address = (f: Filter, extra: Record<string, string> = {}) =>
  new URLSearchParams(Object.entries({ ...f, ...extra }).filter((e): e is [string, string] => Boolean(e[1]))).toString()
const longDay = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const lastDay = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10)

/** "in 2024", "in March 2025", "since 2022": the shortest true way to say the dates. */
function when(from: string | undefined, to: string | undefined, first: string, last: string): string {
  if (!from && !to) return `since ${first.slice(0, 4)}`
  if (from && to && from.slice(0, 4) === to.slice(0, 4) && from.endsWith('-01-01') && to.endsWith('-12-31')) return `in ${from.slice(0, 4)}`
  if (from && to && from.slice(0, 7) === to.slice(0, 7) && from.endsWith('-01') && to === lastDay(to.slice(0, 7)))
    return `in ${new Date(from).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`
  return `from ${longDay(from ?? first)} to ${longDay(to ?? last)}`
}

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCan('view')
  const params = await searchParams
  const [covers, groups] = await Promise.all([span(), groupNames()])
  if (!covers) {
    return (
      <>
        <Header user={user} here="/history" />
        <main className="px-4 py-16 text-center sm:px-6">
          <h1 className="text-2xl font-semibold">The record of past events isn’t loaded</h1>
          <p className="mt-2 text-quiet">The README says how to load it.</p>
        </main>
      </>
    )
  }
  const states = STATES().map(({ code, name }) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name))
  const question = typeof params.q === 'string' ? params.q.trim().slice(0, 200) : ''
  const read = question ? readQuestion(question, states, lgas, covers.last, groups) : null
  // A question becomes filters in the address. Then the page has one way to work, whichever way you asked.
  if (read && !('asked' in params)) redirect(`/history?${address(read, { q: question, asked: '1', missing: '' })}`)

  const f = readFilter(params)
  const show = Math.min(200, Math.max(15, Number(params.show) || 15))
  const byMonth = Boolean(f.from) && Date.parse(f.to ?? covers.last) - Date.parse(f.from!) < 800 * 864e5
  const [{ total, time, places, unplaced }, events] = await Promise.all([overview(f, byMonth), listEvents(f, show + 1)])
  const name = (code: string) => states.find((s) => s.code === code)?.name ?? code
  const place = f.state ? [f.lga, name(f.state)].filter(Boolean).join(', ') : 'Nigeria'
  const period = when(f.from, f.to, covers.first, covers.last)

  // Two full years side by side show which way it is going. This year isn't finished, so it isn't used.
  const full = Number(covers.last.slice(0, 4)) - 1
  const [older, newer] = [full - 1, full].map((y) => time.find((t) => t.name === String(y))?.deaths ?? 0)
  const change = !f.from && !f.to && older >= 20 ? Math.round(((newer - older) / older) * 100) : null

  return (
    <>
      <Header user={user} here="/history" />
      <main className="px-4 pb-10 sm:px-6">
        <Form action="/history" className="grid max-w-3xl grid-cols-[minmax(0,1fr)_auto] gap-3">
          <input key={question} name="q" defaultValue={question} aria-label="Ask about past events" placeholder="Attacks on villages in Zamfara since 2023" maxLength={200} className="field text-lg" />
          <button className="button button-main">Search events</button>
        </Form>
        {read?.missing && (
          <p role="status" className="mt-3 rounded-md bg-panel px-3 py-2">This record has no count of {read.missing}. It only holds events where someone was killed, so these are those events.</p>
        )}

        <h1 className="mt-6 max-w-4xl text-3xl leading-tight font-semibold text-balance">
          {total.events === 0 ? `No deadly events recorded in ${place} ${period}` : `${died(total.deaths)} in ${number(total.events)} ${total.events === 1 ? 'event' : 'events'} in ${place} ${period}`}
        </h1>
        {total.drafts < total.events || total.events === 0 ? (
          <p className="mt-3 max-w-4xl rounded-md bg-panel px-4 py-3 text-lg">
            <strong>Attacks by unnamed bandits are missing before {covers.last.slice(0, 4)}.</strong> Finished years only count groups that could be named, so places like Zamfara look far safer than they were.
          </p>
        ) : null}
        <p className="mt-3 max-w-4xl">
          {total.high > total.low && `Sources disagree: between ${number(total.low)} and ${number(total.high)}. `}
          {change !== null && `${full} had ${change === 0 ? 'as many deaths as' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'fewer'} deaths than`} ${full - 1}. `}
          <Link href="/how#record" className="underline">What this record misses</Link>
        </p>
        {total.drafts > 0 && (
          <p className="mt-2 max-w-4xl">
            <strong>{covers.last.slice(0, 4)} is a first draft.</strong> {number(total.unchecked)} of its {number(total.drafts)} events {f.state || f.kind || f.group || f.from || f.to ? 'here ' : ''}still need checking, so don’t compare it with finished years.
          </p>
        )}

        <div className="mt-5"><Filters filter={f} states={states} lgas={f.state ? lgas(f.state).toSorted() : []} groups={groups} first={covers.first} last={covers.last} /></div>

        {total.events > 0 && (
          <>
            <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <HistoryMap query={address(f)} whole={!f.state} />
              <div className="grid content-start gap-7">
                <Time rows={time} byMonth={byMonth} filter={f} last={covers.last} />
                {places.length > 0 && !f.lga && (
                  <section>
                    <h2 className="text-lg font-semibold">Deaths by {f.state ? 'local government area' : 'state'}</h2>
                    <ul className="mt-2 grid gap-1">
                      {places.slice(0, 8).map((p) => (
                        <li key={p.name}>
                          <Link href={`/history?${address({ ...f, ...(f.state ? { lga: p.name } : { state: p.name }) })}`} scroll={false} className="grid min-h-8 grid-cols-[8.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 rounded hover:bg-raised">
                            <span className="truncate underline decoration-line underline-offset-4">{f.state ? p.name : name(p.name)}</span>
                            <span className="h-4 bg-[#548694]" style={{ width: `${(p.deaths / Math.max(1, places[0].deaths)) * 100}%` }} />
                            <span className="text-right tabular-nums">{number(p.deaths)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
            {unplaced > 0 && <p className="mt-2 text-sm text-quiet">{number(unplaced)} of these events have no exact place, so the map leaves them out.</p>}

            <section className="mt-8">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <h2 className="text-2xl font-semibold">Newest first</h2>
                <a href={`/api/history?${address(f, { format: 'csv' })}`} className="button button-plain">Download as a spreadsheet</a>
              </div>
              <ul className="mt-3 divide-y divide-line">
                {events.slice(0, show).map((e) => (
                  <li key={e.id} className="grid gap-x-6 py-3 md:grid-cols-[9rem_minmax(0,1.3fr)_minmax(0,1fr)]">
                    <time dateTime={e.day} className="text-quiet tabular-nums">{new Date(e.day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</time>
                    <div>
                      <p className="font-semibold">{eventText(e)}</p>
                      <p>{[e.state && / (area|state)$/.test(e.place ?? '') ? null : e.place, e.lga, e.state && name(e.state)].filter((x, i, all) => x && all.indexOf(x) === i).join(', ') || 'Place not known'}</p>
                      <p className="sr-only">{EVENT_KIND_TEXT[e.kind]}</p>
                    </div>
                    <div>
                      <p>{e.deaths ? died(e.deaths) : 'Deaths reported but not certain'}{e.deathsHigh > e.deathsLow && ` (${number(e.deathsLow)} to ${number(e.deathsHigh)})`}{e.unchecked && '. Still being checked'}</p>
                      <p className="text-sm text-quiet wrap-anywhere">{e.source ?? 'Source not named'}. Event {e.id}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {events.length > show && show < 200 && <Link href={`/history?${address(f, { q: question, asked: question && '1', show: String(show + 45) })}`} scroll={false} className="button button-plain mt-3">Show more</Link>}
            </section>
          </>
        )}
        <p className="mt-8 text-sm text-quiet">
          Real events, {longDay(covers.first)} to {longDay(covers.last)}, from the{' '}
          <a href="https://ucdp.uu.se" className="underline">Uppsala Conflict Data Program</a> (<a href="https://creativecommons.org/licenses/by/4.0/" className="underline">CC BY 4.0</a>). States and areas added by us.
        </p>
      </main>
    </>
  )
}

function Time({ rows, byMonth, filter, last }: { rows: Row[]; byMonth: boolean; filter: Filter; last: string }) {
  // Fill the gaps, so a quiet year shows as an empty space and not as nothing at all.
  const names: string[] = []
  if (byMonth) {
    const [end, at] = [(filter.to ?? last).slice(0, 7), new Date(`${filter.from!.slice(0, 7)}-01T00:00:00Z`)]
    for (; at.toISOString().slice(0, 7) <= end; at.setUTCMonth(at.getUTCMonth() + 1)) names.push(at.toISOString().slice(0, 7))
  } else for (let y = +(filter.from?.slice(0, 4) ?? rows[0].name); y <= +(filter.to ?? last).slice(0, 4); y++) names.push(String(y))
  const bars = names.map((name) => rows.find((r) => r.name === name) ?? { name, events: 0, deaths: 0 })
  const top = Math.max(1, ...bars.map((b) => b.deaths))
  const label = (n: string) => (byMonth ? new Date(`${n}-01`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : n)
  return (
    <section>
      <h2 className="text-lg font-semibold">Deaths by {byMonth ? 'month' : 'year'}</h2>
      <div className="mt-2 flex h-36 items-end gap-px">
        {bars.map((b) => {
          const [from, to] = byMonth ? [`${b.name}-01`, lastDay(b.name)] : [`${b.name}-01-01`, `${b.name}-12-31`]
          const text = `${label(b.name)}: ${died(b.deaths)}${b.draft ? ', first draft' : ''}`
          return (
            <Link key={b.name} href={`/history?${address({ ...filter, from, to })}`} scroll={false} title={text} aria-label={text} className="group flex h-full min-w-0 flex-1 items-end">
              <span className={`w-full ${b.draft ? 'border-2 border-b-0 border-dashed border-[#548694] group-hover:border-[#1b4b59]' : 'bg-[#548694] group-hover:bg-[#1b4b59]'}`} style={{ height: `${(b.deaths / top) * 100}%`, minHeight: b.deaths ? 2 : 0 }} />
            </Link>
          )
        })}
      </div>
      <p className="mt-1 flex justify-between text-sm text-quiet"><span>{label(bars[0].name)}</span>{bars.length > 1 && <span>{label(bars.at(-1)!.name)}</span>}</p>
      <p className="text-sm text-quiet">Tallest bar: {number(top)}.{bars.some((b) => b.draft) && ' Dashed bars are a first draft.'}</p>
    </section>
  )
}
