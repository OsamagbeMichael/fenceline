'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { placeText } from '@/lib/describe'
import { useDisplay } from '@/lib/display'
import { StartFeed } from '@/components/PracticeFeed'
import type { LatLng } from '@/lib/geo'
import { can } from '@/lib/permissions'
import type { Camera, Incident, Role, Unit } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { AGENCIES, KIND_TEXT, KINDS, PRIORITIES, PRIORITY_TEXT, STATUS_TEXT } from '@/lib/workflow'
import { addPinAction, clearPracticeAction, placeCameraAction } from '../actions'
import { NationMap } from './NationMap'

export type State = { code: string; name: string; lat: number; lng: number }
type Data = { incidents: Incident[]; units: Unit[]; cameras: Camera[] }
const FIRST = 8

export function MapDesk({ role, states, practice }: { practice: boolean; role: Role; states: State[] }) {
  const router = useRouter()
  const query = useSearchParams()
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Data | null>('/api/map', null, lowData ? 15_000 : 4000)

  const state = states.find((s) => s.code === query.get('state')) ?? null
  const agency = AGENCIES.find((a) => a === query.get('agency')) ?? null
  const camera = can(role, 'zone') ? data?.cameras.find((c) => c.id === query.get('place') && !c.practice) : undefined
  const adding = can(role, 'pin') && query.has('add')
  const [spot, setSpot] = useState<LatLng | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [all, setAll] = useState(false)

  // State, agency and mode live in the address, so a view can be shared and survives a refresh.
  const go = (change: Record<string, string | null>) => {
    const next = new URLSearchParams(query)
    for (const [key, value] of Object.entries(change)) if (value === null) next.delete(key)
    else next.set(key, value)
    router.replace(`/map?${next}`, { scroll: false })
    setSpot(null)
    setMessage(null)
    setAll(false)
  }

  const incidents = (data?.incidents ?? []).filter((i) => !agency || i.agency === agency)
  const units = (data?.units ?? []).filter((u) => !agency || u.agency === agency)
  const here = state ? incidents.filter((i) => i.state === state.code) : []
  const counted = states
    .map((s) => ({ ...s, open: incidents.filter((i) => i.state === s.code).length }))
    .sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
  const placing = Boolean(camera) || adding

  const { act, error } = useAct()
  const save = (work: () => Promise<string>) => act(async () => {
    const done = await work()
    await refresh()
    go({ add: null, place: null })
    setMessage(done)
  })

  return (
    <main className="grid grow gap-6 px-4 pb-6 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <NationMap
        states={counted} state={state} incidents={incidents} units={units} cameras={data?.cameras ?? []}
        spot={spot} onSpot={placing ? setSpot : null} onState={(code) => go({ state: code })}
      />
      <section aria-label="Details" className="flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
        {lost && <p role="alert" className="text-alarm">Connection lost. The map may be out of date.</p>}
        {error && <p role="alert" className="text-alarm">{error}</p>}
        {message && <p role="status" className="rounded-md bg-raised px-3 py-2">{message}</p>}

        {camera ? (
          <PlaceCamera key={camera.id} camera={camera} spot={spot} setSpot={setSpot} cancel={() => go({ place: null })}
            save={(at) => save(async () => ((await placeCameraAction(camera.id, at.lat, at.lng)) ? `${camera.name} is on the map.` : 'That place is outside Nigeria.'))} />
        ) : adding ? (
          <AddPin spot={spot} setSpot={setSpot} cancel={() => go({ add: null })}
            save={(pin) => save(async () => { const ref = await addPinAction(pin); return ref ? `${ref} added.` : 'That place is outside Nigeria.' })} />
        ) : (
          <>
            <div className="flex items-end justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold">{state?.name ?? 'Nigeria'}</h1>
                <p className="text-quiet">{(state ? here : incidents).length} open incidents</p>
              </div>
              {state && <button onClick={() => go({ state: null })} className="button button-plain">All states</button>}
            </div>
            <select aria-label="Agency" value={agency ?? ''} onChange={(e) => go({ agency: e.target.value || null })} className="field">
              <option value="">All agencies</option>
              {AGENCIES.map((a) => <option key={a}>{a}</option>)}
            </select>

            {!data ? <div className="h-80 rounded-md bg-panel" aria-busy="true" /> : (
              <ul className="-mx-3">
                {state ? here.slice(0, all ? undefined : FIRST).map((i) => (
                  <li key={i.id}>
                    <Link href={`/command?incident=${i.id}`} className="block rounded-md px-3 py-2 hover:bg-raised">
                      <span className="flex justify-between gap-3">
                        <span className="font-semibold underline decoration-line underline-offset-4">{KIND_TEXT[i.kind]}</span>
                        <span className={i.status === 'sent' ? 'font-semibold text-alarm' : 'text-quiet'}>{STATUS_TEXT[i.status]}</span>
                      </span>
                      <span className="text-quiet">{i.lga ?? placeText(i)}, {i.agency}</span>
                    </Link>
                  </li>
                )) : counted.slice(0, all ? undefined : FIRST).map((s) => (
                  <li key={s.code}>
                    <button onClick={() => go({ state: s.code })} className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-md px-3 hover:bg-raised">
                      <span className="underline decoration-line underline-offset-4">{s.name}</span>
                      <span className={s.open ? 'font-semibold tabular-nums' : 'text-quiet tabular-nums'}>{s.open}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {state && data && here.length === 0 && <p className="text-quiet">Nothing open in {state.name}.</p>}
            {!all && (state ? here : counted).length > FIRST && <button onClick={() => setAll(true)} className="button button-plain">Show more</button>}

            <div className="mt-auto grid gap-3">
              {can(role, 'pin') && <button onClick={() => go({ add: '1' })} className="button button-main">Add incident</button>}
              {practice && can(role, 'clear') && <StartFeed />}
              {can(role, 'clear') && incidents.some((i) => i.practice) && (
                <button
                  className="button button-plain"
                  onClick={() => {
                    if (confirm('Clear every open practice incident? They leave the map and lists but stay in the database.')) {
                      save(async () => `${await clearPracticeAction()} practice incidents cleared.`)
                    }
                  }}
                >
                  Clear practice incidents
                </button>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  )
}

/** Click the map, or type the numbers. Both fill in the same place. */
function Where({ spot, setSpot }: { spot: LatLng | null; setSpot: (at: LatLng | null) => void }) {
  const [typed, setTyped] = useState('')
  return (
    <label className="grid gap-1">
      Click the map, or type latitude, longitude
      <input
        className="field tabular-nums" inputMode="text"
        value={spot && !typed ? `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}` : typed}
        onFocus={() => { if (spot) setTyped(`${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`) }}
        onBlur={() => { if (spot) setTyped('') }}
        onChange={(e) => {
          setTyped(e.target.value)
          const found = e.target.value.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/)
          setSpot(found && Math.abs(+found[1]) <= 90 && Math.abs(+found[2]) <= 180 ? { lat: +found[1], lng: +found[2] } : null)
        }}
      />
    </label>
  )
}

type Placing = { spot: LatLng | null; setSpot: (at: LatLng | null) => void; cancel: () => void }

function PlaceCamera({ camera, spot, setSpot, cancel, save }: Placing & { camera: Camera; save: (at: LatLng) => void }) {
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Where is the {camera.name.toLowerCase()} camera?</h1>
      <Where spot={spot} setSpot={setSpot} />
      <button disabled={!spot} onClick={() => save(spot!)} className="button button-main">Save position</button>
      <button onClick={cancel} className="button button-plain">Cancel</button>
    </div>
  )
}

function AddPin({ spot, setSpot, cancel, save }: Placing & { save: (pin: LatLng & { kind: string; priority: string; summary: string }) => void }) {
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        if (spot) save({ ...spot, kind: String(form.get('kind')), priority: String(form.get('priority')), summary: String(form.get('summary')) })
      }}
    >
      <h1 className="text-2xl font-semibold">Add a practice incident</h1>
      <Where spot={spot} setSpot={setSpot} />
      <label className="grid gap-1">What happened
        <select name="kind" className="field">{KINDS.map((k) => <option key={k} value={k}>{KIND_TEXT[k]}</option>)}</select>
      </label>
      <label className="grid gap-1">Priority
        <select name="priority" defaultValue="medium" className="field">{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_TEXT[p]}</option>)}</select>
      </label>
      <label className="grid gap-1">Details
        <textarea name="summary" required maxLength={500} rows={3} className="field py-2" />
      </label>
      <button disabled={!spot} className="button button-main">Save incident</button>
      <button type="button" onClick={cancel} className="button button-plain">Cancel</button>
    </form>
  )
}
