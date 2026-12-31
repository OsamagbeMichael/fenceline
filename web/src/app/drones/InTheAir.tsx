'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { lasted } from '@/lib/cover-rules'
import { battery, type Phase, where } from '@/lib/drone-rules'
import type { Drone, Flight } from '@/lib/drones'
import { clock } from '@/lib/time'
import { useAct } from '@/lib/use-act'
import { recallDroneAction, reportFlightAction } from '../actions'
import { DroneMap } from './DroneMap'
import { percent } from './Drones'
import { DroneView } from './DroneView'

const PHASE: Record<Phase, string> = { out: 'On the way', there: 'Looking', back: 'Flying home', landed: 'Landed' }

export function InTheAir({ flight, drone, skew, lost, refresh }: { flight: Flight; drone: Drone; skew: number; lost: boolean; refresh: () => Promise<void> }) {
  const router = useRouter()
  const { act, busy, error } = useAct()
  const [now, setNow] = useState(() => Date.now() + skew)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + skew), 250)
    return () => clearInterval(timer)
  }, [skew])

  const { phase, seconds } = where(flight, now)
  const over = phase === 'landed'
  const charge = battery(drone, flight, Math.min(now, Date.parse(flight.landsAt)))
  const people = flight.people === 1 ? 'one person' : `${flight.people} people`
  return (
    <main className="grid grow content-start gap-6 px-4 pb-4 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="min-w-0">
        {over ? (
          <div className="relative aspect-video overflow-hidden rounded-md bg-panel">
            {flight.spottedAt
              // eslint-disable-next-line @next/next/no-img-element -- a private picture must skip the image cache
              ? <img src={`/api/drones/picture/${flight.id}`} alt={`What ${flight.drone} saw when the AI first found someone`} className="size-full object-cover" />
              : <p className="absolute inset-0 grid place-items-center px-6 text-center text-quiet">The AI saw nobody, so no picture was kept.</p>}
          </div>
        ) : <DroneView flight={flight} skew={skew} />}
        <p className="mt-1.5 text-quiet">{over && flight.spottedAt ? `${clock(flight.spottedAt)}, when the AI first found someone. ` : ''}Practice view, drawn in 3D. The AI looking at it is real.</p>
      </div>

      <section aria-label="Flight" className="flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
        <div>
          <h1 className="text-2xl font-semibold">{flight.drone}</h1>
          <p>{flight.reason}</p>
        </div>
        <div>
          <p aria-live="polite" className="text-xl font-semibold">{PHASE[phase]}</p>
          <p className="min-h-6 text-quiet tabular-nums">
            {phase === 'out' && `There in ${lasted(seconds)}`}
            {phase === 'there' && `Turns back by itself in ${lasted(seconds)}`}
            {phase === 'back' && `Home in ${lasted(seconds)}. ${flight.recalledBy ? `Called back by ${flight.recalledBy}.` : 'It came back to keep enough battery.'}`}
            {over && `At ${clock(flight.landsAt)}. Sent by ${flight.sentBy}.`}
          </p>
        </div>
        <div>
          <p className="flex justify-between">Battery <span className="font-semibold tabular-nums">{percent(charge)}</span></p>
          <div className="mt-1 h-2 rounded-full bg-raised"><div className={`h-full rounded-full ${charge <= 0.25 ? 'bg-alarm' : 'bg-ink'}`} style={{ width: percent(charge) }} /></div>
        </div>
        <div>
          <p className="font-semibold">{flight.people ? `The AI found ${people} at ${clock(flight.spottedAt!)}` : over ? 'The AI saw nobody' : 'The AI hasn’t found anyone yet'}</p>
          {flight.scene === 'guard'
            ? <p className="text-quiet">The AI usually misses someone lying down. Look for yourself.</p>
            : !flight.people && phase !== 'out' && <p className="text-quiet">It can miss people, so look for yourself.</p>}
        </div>
        {(lost || error || problem) && <p role="alert" className="text-alarm">{problem ?? error ?? 'Connection lost. The drone still comes home by itself.'}</p>}
        <div className="grid gap-3">
          {flight.incidentId
            ? <Link href={`/command?incident=${flight.incidentId}`} className="button button-main">Open {flight.reference}</Link>
            : phase !== 'out' && (
              <button
                disabled={busy} className="button button-main"
                onClick={() => act(async () => {
                  const incident = await reportFlightAction(flight.id)
                  if (incident) router.push(`/command?incident=${incident}`)
                  else setProblem('Someone already dismissed that alert.')
                })}
              >
                Make it an incident
              </button>
            )}
          {(phase === 'out' || phase === 'there') && (
            <button disabled={busy} onClick={() => act(async () => { await recallDroneAction(flight.id); await refresh() })} className="button button-plain">Call it back</button>
          )}
          <Link href="/drones" className="button button-plain">All drones</Link>
        </div>
        {!over && <DroneMap drones={[drone]} flights={[flight]} target={null} className="h-52 shrink-0 max-lg:hidden" />}
      </section>
    </main>
  )
}
