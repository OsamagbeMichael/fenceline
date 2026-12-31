'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { calm, useMap } from '@/components/use-map'
import { useDisplay } from '@/lib/display'
import { can } from '@/lib/permissions'
import { dayAndClock } from '@/lib/time'
import type { Role, Vehicle } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { acceptHandoverAction, approveHandoverAction, recordSightingAction, resetPracticeVehicleAction } from '../actions'

type State = { code: string; name: string }

// A made-up chase down the Kaduna to Abuja road, for practice. The computer isn't told where it goes next.
const CHASE = [
  { place: 'Kaduna south checkpoint', lat: 10.36, lng: 7.44 },
  { place: 'Kateri', lat: 10.02, lng: 7.4 },
  { place: 'Jere', lat: 9.56, lng: 7.42 },
]

export function Vehicles({ role, states }: { role: Role; states: State[] }) {
  const chosen = Number(useSearchParams().get('vehicle'))
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Vehicle[] | null>('/api/vehicles', null, lowData ? 12_000 : 3000)
  if (!data) {
    return <main className="px-4 sm:px-6" aria-busy="true">{lost ? <p role="alert" className="text-alarm">Can’t load vehicles. Trying again.</p> : <div className="h-96 rounded-md bg-panel" />}</main>
  }
  const vehicle = data.find((v) => v.id === chosen) ?? data[0]
  if (!vehicle) {
    return (
      <main className="px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-semibold">No vehicles on the list</h1>
        <p className="mt-2 text-quiet">Vehicles leave the list by themselves on their end date.</p>
      </main>
    )
  }
  return (
    <main className="grid gap-6 px-4 pb-6 sm:px-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <nav aria-label="Vehicles">
        {lost && <p role="alert" className="mb-2 text-alarm">Connection lost. This may be out of date.</p>}
        <ul className="grid gap-1">
          {data.map((v) => (
            <li key={v.id}>
              <Link href={`/vehicles?vehicle=${v.id}`} scroll={false} aria-current={v === vehicle ? 'page' : undefined} className="block rounded-md px-3 py-2.5 hover:bg-raised aria-[current]:bg-panel">
                <span className="block font-semibold">{v.plate}</span>
                <span className="text-quiet">{v.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Detail key={vehicle.id} vehicle={vehicle} role={role} states={states} refresh={refresh} />
    </main>
  )
}

function Detail({ vehicle, role, states, refresh }: { vehicle: Vehicle; role: Role; states: State[]; refresh: () => Promise<void> }) {
  const name = (code: string) => states.find((s) => s.code === code)?.name ?? code
  const { crossing, sightings, handovers } = vehicle
  const asked = crossing && handovers.some((h) => h.from === crossing.from && h.to === crossing.to)

  const { act: run, busy, error } = useAct()
  const act = (work: () => Promise<unknown>) => run(async () => { await work(); await refresh() })
  const chase = () => act(async () => {
    await resetPracticeVehicleAction(vehicle.id)
    await refresh()
    for (const stop of CHASE) {
      await recordSightingAction(vehicle.id, stop)
      await refresh()
      await new Promise((r) => setTimeout(r, 2200))
    }
  })

  return (
    <article>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{vehicle.plate}</h1>
          <p className="text-quiet">{vehicle.reason}. Leaves the list on {new Date(vehicle.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.</p>
        </div>
        {vehicle.practice && can(role, 'vehicles') && (
          <button onClick={chase} disabled={busy} className={`button ${crossing && !asked ? 'button-plain' : 'button-main'}`}>Play a practice chase</button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-alarm">{error}</p>}

      {crossing && !asked && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-raised p-4">
          <p className="text-lg">On this line it reaches <strong>{name(crossing.to)}</strong> in about {crossing.km} km. Tell them now?</p>
          {can(role, 'handover') && (
            <button disabled={busy} onClick={() => act(() => approveHandoverAction(vehicle.id))} className="button button-main">Hand over to {name(crossing.to)}</button>
          )}
        </div>
      )}
      {handovers.map((h) => (
        <div key={h.id} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md bg-raised p-4">
          <p className="text-lg">{h.status === 'accepted' ? `${name(h.to)} has taken over from ${name(h.from)}.` : `Waiting for ${name(h.to)} to accept.`}</p>
          {h.status === 'approved' && can(role, 'handover') && (
            <button disabled={busy} onClick={() => act(() => acceptHandoverAction(h.id))} className="button button-plain">Accept for {name(h.to)}</button>
          )}
        </div>
      ))}

      <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <Route vehicle={vehicle} />
        <div>
          <h2 className="font-semibold">Seen</h2>
          {sightings.length === 0 && <p className="mt-1 text-quiet">Not seen yet.</p>}
          <ol className="mt-1">
            {sightings.toReversed().map((s) => (
              <li key={s.seenAt + s.place} className="flex justify-between gap-3 py-1.5"><span>{s.place}</span><time dateTime={s.seenAt} className="text-quiet tabular-nums">{dayAndClock(s.seenAt)}</time></li>
            ))}
          </ol>
        </div>
      </div>
    </article>
  )
}

function Route({ vehicle: { sightings, crossing } }: { vehicle: Vehicle }) {
  const box = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(box, { cooperativeGestures: true })
  const key = JSON.stringify(sightings.map((s) => [s.lng, s.lat]))
  const ahead = crossing?.km ?? 0

  useEffect(() => {
    if (!map) return
    const points = JSON.parse(key) as [number, number][]
    let gone = false
    let made: { remove(): void }[] = []
    import('maplibre-gl').then(({ LngLatBounds, Marker }) => {
      if (gone) return
      made = points.map((at, i) => {
        const el = document.createElement('div')
        el.className = `map-tag ${i === points.length - 1 ? 'map-tag-spot' : ''}`
        el.textContent = String(i + 1)
        return new Marker({ element: el }).setLngLat(at).addTo(map)
      })
      const line = (coordinates: [number, number][]) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } })
      // Dashes show the guess: straight on from the last two places it was seen.
      const [a, b] = points.slice(-2)
      const dy = b ? b[1] - a[1] : 0
      const dx = b ? b[0] - a[0] : 0
      const reach = b && ahead ? (ahead + 8) / (111 * Math.hypot(dy, dx * Math.cos((b[1] * Math.PI) / 180))) : 0
      const guess: [number, number][] = reach ? [b, [b[0] + dx * reach, b[1] + dy * reach]] : []
      for (const [id, coordinates, paint] of [
        ['route', points, { 'line-color': '#1b1d1a', 'line-width': 4 }],
        ['guess', guess, { 'line-color': '#c42b10', 'line-width': 3, 'line-dasharray': [2, 2] }],
      ] as const) {
        if (map.getLayer(id)) map.removeLayer(id)
        if (map.getSource(id)) map.removeSource(id)
        if (coordinates.length < 2) continue
        map.addSource(id, { type: 'geojson', data: line([...coordinates]) })
        map.addLayer({ id, type: 'line', source: id, paint: paint as object })
      }
      if (points.length) {
        const all = new LngLatBounds()
        for (const p of [...points, ...guess]) all.extend(p)
        map.fitBounds(all, { padding: 70, maxZoom: 10, animate: !calm() })
      }
    })
    return () => {
      gone = true
      made.forEach((m) => m.remove())
    }
  }, [map, key, ahead])

  return (
    <div className="relative h-[26rem] overflow-hidden rounded-md bg-raised">
      <div ref={box} className="size-full" />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The map didn’t load. The places are in the list.</p>}
    </div>
  )
}
