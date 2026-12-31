'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { lasted } from '@/lib/cover-rules'
import { plan, quickest, where } from '@/lib/drone-rules'
import type { Drone, Flight, Target } from '@/lib/drones'
import { dayAndClock } from '@/lib/time'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { sendDroneAction } from '../actions'
import { DroneMap } from './DroneMap'
import { InTheAir } from './InTheAir'

export type Data = { drones: Drone[]; targets: Target[]; flights: Flight[]; now: string }
const FIRST = 6
export const percent = (n: number) => `${Math.round(n * 100)}%`
const saw = (f: Flight) => (f.people ? `Saw ${f.people === 1 ? '1 person' : `${f.people} people`}` : 'Saw nobody')

export function Drones() {
  const query = useSearchParams()
  const router = useRouter()
  const past = Number(query.get('past')) || FIRST
  const { data, lost, refresh } = usePoll<Data | null>(`/api/drones?past=${past}&flight=${Number(query.get('flight')) || ''}`, null, 2000)
  const [skew, setSkew] = useState(0) // how far this computer's clock is from the server's
  const now = data?.now
  useEffect(() => { if (now) setSkew(Date.parse(now) - Date.now()) }, [now]) // eslint-disable-line react-hooks/set-state-in-effect -- the clock can only be compared when an answer arrives

  if (!data) return <main className="grow px-4 pb-4 sm:px-6" aria-busy="true">{lost ? <p role="alert" className="text-alarm">Can’t load the drones. Trying again.</p> : <div className="h-96 rounded-md bg-panel" />}</main>
  const id = Number(query.get('flight'))
  const flight = data.flights.find((f) => f.id === id)
  if (flight) return <InTheAir key={flight.id} flight={flight} drone={data.drones.find((d) => d.id === flight.unitId)!} skew={skew} lost={lost} refresh={refresh} />
  return <Choose data={data} past={past} lost={lost} sent={(n) => { refresh(); router.push(`/drones?flight=${n}`) }} />
}

function Choose({ data, past, lost, sent }: { data: Data; past: number; lost: boolean; sent: (flight: number) => void }) {
  const query = useSearchParams()
  const router = useRouter()
  const { act, busy, error } = useAct()
  const [problem, setProblem] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)

  // Places no drone could reach, even fully charged, aren't worth a line.
  const targets = data.targets.filter((t) => data.drones.some((d) => plan(d, 1, d, t).ok))
  const target = targets.find((t) => t.key === query.get('to')) ?? targets[0]
  const drones = data.drones.map((d) => ({ ...d, plan: target ? plan(d, d.battery, d, target) : { ok: false as const, why: 'far' as const } }))
  const best = quickest(drones)
  const drone = drones.find((d) => d.id === picked && d.plan.ok && !d.busy) ?? best
  const flying = data.drones.filter((d) => d.flightId)
  const flights = data.flights.slice(0, past)

  const go = (change: Record<string, string>) => {
    const next = new URLSearchParams(query)
    for (const [key, value] of Object.entries(change)) next.set(key, value)
    router.replace(`/drones?${next}`, { scroll: false })
    setProblem(null)
  }
  return (
    <main className="grid grow gap-6 px-4 pb-4 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <DroneMap drones={data.drones} flights={data.flights} target={target ?? null} className="min-h-[40dvh]" />
      <section aria-label="Send a drone" className="flex flex-col gap-4 max-lg:order-first lg:min-h-0 lg:overflow-y-auto">
        {lost && <p role="alert" className="text-alarm">Connection lost. This may be out of date.</p>}
        {flying.map((d) => (
          <Link key={d.id} href={`/drones?flight=${d.flightId}`} className="flex min-h-11 items-center justify-between rounded-md bg-raised px-3 font-semibold hover:bg-line">
            {d.name} is in the air <span className="underline underline-offset-4">Watch</span>
          </Link>
        ))}
        <h1 className="text-2xl font-semibold">Where should a drone look?</h1>
        {!target ? <p className="text-quiet">Nothing within reach needs checking.</p> : (
          <>
            <div role="radiogroup" aria-label="Place" className="grid gap-1">
              {targets.slice(0, all ? undefined : 5).map((t) => (
                <label key={t.key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 hover:bg-raised has-checked:bg-raised">
                  <input type="radio" name="to" checked={t.key === target.key} onChange={() => go({ to: t.key })} className="size-5 accent-hazard" />
                  {t.text}
                </label>
              ))}
              {!all && targets.length > 5 && <button onClick={() => setAll(true)} className="button button-plain">Show more</button>}
            </div>
            <label className="grid gap-1">Drone
              <select value={drone?.id ?? ''} onChange={(e) => setPicked(e.target.value)} className="field">
                {!drone && <option value="">No drone can go right now</option>}
                {drones.map((d) => (
                  <option key={d.id} value={d.id} disabled={!!d.busy || !d.plan.ok}>
                    {d.name}, {d.busy ? d.busy.toLowerCase().replace(/^pra-/, 'on PRA-') : d.plan.ok ? `there in ${lasted(d.plan.seconds)}` : d.plan.why === 'far' ? 'too far away' : 'charging'}, battery {percent(d.battery)}
                  </option>
                ))}
              </select>
            </label>
            {drone?.plan.ok && <p className="text-quiet">It can look for {Math.floor(drone.plan.stay / 60)} minutes, then flies home with {percent(0.2)} battery left.</p>}
            {(problem ?? error) && <p role="alert" className="text-alarm">{problem ?? error}</p>}
            <button
              disabled={busy || !drone} className="button button-main"
              onClick={() => act(async () => {
                const answer = await sendDroneAction(drone!.id, target.key)
                if ('flight' in answer) sent(answer.flight)
                else setProblem(answer.problem)
              })}
            >
              {drone ? `Send ${drone.name}` : 'Send drone'}
            </button>
          </>
        )}
        {flights.length > 0 && (
          <section className="mt-4">
            <h2 className="text-lg font-semibold">Past flights</h2>
            <ul className="-mx-3 mt-1">
              {flights.map((f) => (
                <li key={f.id}>
                  <Link href={`/drones?flight=${f.id}`} className="block rounded-md px-3 py-2 hover:bg-raised">
                    <span className="flex justify-between gap-3">
                      <span className="font-semibold underline decoration-line underline-offset-4">{f.drone}</span>
                      <span className={f.people ? 'font-semibold' : 'text-quiet'}>{where(f, Date.parse(data.now)).phase === 'landed' || f.people ? saw(f) : 'In the air'}</span>
                    </span>
                    <span className="text-quiet">{f.reason}, {dayAndClock(f.launchedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {data.flights.length > past && <button onClick={() => go({ past: String(past + 20) })} className="button button-plain mt-2 w-full">Show more</button>}
          </section>
        )}
      </section>
    </main>
  )
}
