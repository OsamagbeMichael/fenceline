'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { placeText } from '@/lib/describe'
import { useDisplay } from '@/lib/display'
import { died, number } from '@/lib/history-text'
import type { LatLng } from '@/lib/geo'
import type { Kind } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { routeKm } from '@/lib/watch'
import type { Leg, Watched } from '@/lib/watches'
import { KIND_TEXT, KINDS, STATUS_TEXT } from '@/lib/workflow'
import { addWatchAction, removeWatchAction, seenWatchAction } from '../actions'
import { WatchMap } from './WatchMap'

type State = { code: string; name: string; lgas: string[] }
type Data = { watches: Watched[]; past: { until: string; legs: Leg[] } | null }

const events = (n: number) => `${number(n)} ${n === 1 ? 'event' : 'events'}`

export function Watches({ states }: { states: State[] }) {
  const router = useRouter()
  const query = useSearchParams()
  const chosenId = Number(query.get('watch')) || null
  const adding = query.has('add')
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Data | null>(`/api/watches?id=${chosenId ?? ''}`, null, lowData ? 15_000 : 5000)
  const [points, setPoints] = useState<LatLng[]>([])
  const [km, setKm] = useState(10)
  const [area, setArea] = useState<{ state: string; lga: string | null } | null>(null)
  const [drawing, setDrawing] = useState(false)
  const { act, busy, error } = useAct()
  const [problem, setProblem] = useState<string | null>(null)

  const chosen = data?.watches.find((w) => w.id === chosenId)
  const go = (to: string) => {
    router.replace(`/watches${to}`, { scroll: false })
    setPoints([]); setArea(null); setDrawing(false); setProblem(null)
  }

  // Opening a watch marks what it shows as seen.
  const newest = chosen?.fresh ? Math.max(...chosen.open.map((i) => i.id)) : 0
  useEffect(() => {
    if (chosenId && newest) seenWatchAction(chosenId, newest).catch(() => {})
  }, [chosenId, newest])

  return (
    <main className="grid grow gap-6 px-4 pb-6 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <WatchMap
        points={adding ? points : (chosen?.points ?? [])} km={adding ? km : (chosen?.km ?? 0)}
        area={adding ? area : chosen?.state ? { state: chosen.state, lga: chosen.lga } : null}
        incidents={adding ? [] : (chosen?.open ?? data?.watches.flatMap((w) => w.open) ?? [])}
        onSpot={adding && drawing ? (at) => setPoints((p) => (p.length < 12 ? [...p, at] : p)) : null}
      />
      <section aria-label="Details" className="flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
        {lost && <p role="alert" className="text-alarm">Connection lost. This list may be out of date.</p>}
        {(error ?? problem) && <p role="alert" className="text-alarm">{error ?? problem}</p>}
        {adding ? (
          <AddWatch
            states={states} points={points} setPoints={setPoints} km={km} setKm={setKm} setArea={setArea} drawing={drawing} setDrawing={setDrawing} busy={busy}
            cancel={() => go('')}
            save={(watch) => act(async () => {
              const id = await addWatchAction(watch)
              if (id === null) return setProblem('You have 10 watches. Remove one first.')
              await refresh()
              go(`?watch=${id}`)
            })}
          />
        ) : chosen ? (
          <Chosen key={chosen.id} watch={chosen} past={data!.past} states={states} back={() => go('')}
            remove={() => { if (confirm(`Remove the watch “${chosen.name}”?`)) act(async () => { await removeWatchAction(chosen.id); await refresh(); go('') }) }} />
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold">Watches</h1>
              <p className="text-quiet">Choose a place or a route. You hear when something opens there.</p>
            </div>
            {!data ? <div className="h-60 rounded-md bg-panel" aria-busy="true" /> : (
              <ul className="-mx-3">
                {data.watches.map((w) => (
                  <li key={w.id}>
                    <button onClick={() => go(`?watch=${w.id}`)} className="flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-left hover:bg-raised">
                      <span className="min-w-0"><span className="block truncate font-semibold underline decoration-line underline-offset-4">{w.name}</span><span className="text-quiet">{describe(w, states)}</span></span>
                      <span className={w.fresh ? 'shrink-0 font-semibold text-alarm' : 'shrink-0 text-quiet'}>{w.fresh ? `${w.fresh} new` : `${w.open.length} open`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button onClick={() => go('?add=1')} className="button button-main">Add watch</button>
            <ScreenAlerts />
          </>
        )}
      </section>
    </main>
  )
}

function describe(w: Watched, states: State[]): string {
  const what = w.kinds.length ? w.kinds.map((k) => KIND_TEXT[k]).join(', ') : 'Every type'
  const where = w.points
    ? w.points.length > 1 ? `${Math.round(routeKm(w.points))} km route` : `Within ${w.km} km of a point`
    : [w.lga, states.find((s) => s.code === w.state)?.name].filter(Boolean).join(', ')
  return `${where}. ${what}`
}

function Chosen({ watch: w, past, states, back, remove }: { watch: Watched; past: Data['past']; states: State[]; back: () => void; remove: () => void }) {
  const [all, setAll] = useState(false)
  const worst = Math.max(1, ...(past?.legs.map((l) => l.past) ?? []))
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl font-semibold wrap-anywhere">{w.name}</h1><p className="text-quiet">{describe(w, states)}</p></div>
        <button onClick={back} className="button button-plain">All watches</button>
      </div>
      <div>
        <h2 className="font-semibold">{w.open.length ? 'Open now' : 'Nothing is open here now'}</h2>
        <ul className="-mx-3 mt-1">
          {w.open.slice(0, all ? undefined : 5).map((i) => (
            <li key={i.id}>
              <Link href={`/command?incident=${i.id}`} className="flex justify-between gap-3 rounded-md px-3 py-2 hover:bg-raised">
                <span><span className="underline decoration-line underline-offset-4">{KIND_TEXT[i.kind]}</span><span className="block text-quiet">{placeText(i)}{i.practice && ', practice'}</span></span>
                <span className={i.status === 'sent' ? 'shrink-0 font-semibold text-alarm' : 'shrink-0 text-quiet'}>{STATUS_TEXT[i.status]}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!all && w.open.length > 5 && <button onClick={() => setAll(true)} className="button button-plain mt-1">Show more</button>}
      </div>
      {past && (
        <div>
          <h2 className="font-semibold">Real deadly events, last 12 months</h2>
          {past.legs.length > 1 ? (
            <ol className="mt-2 grid gap-3">
              {past.legs.map((l, i) => (
                <li key={i}>
                  <span className="flex justify-between gap-3"><span>{l.from === l.to ? `Inside ${l.from}` : `${l.from} to ${l.to}`}</span><span className="shrink-0 tabular-nums">{l.past === 0 ? 'None' : `${events(l.past)}, ${l.deaths} died`}</span></span>
                  <span className="mt-1 block h-3 bg-raised"><span className="block h-full bg-[#548694]" style={{ width: `${(l.past / worst) * 100}%` }} /></span>
                </li>
              ))}
            </ol>
          ) : <p>{past.legs[0].past === 0 ? 'None recorded.' : `${events(past.legs[0].past)}, ${died(past.legs[0].deaths)}.`}</p>}
          <p className="mt-2 text-sm text-quiet">
            First-draft counts, up to {new Date(past.until).toLocaleDateString('en-GB', { dateStyle: 'long' })}. None recorded doesn’t mean safe. <Link href="/how#record" className="underline">What this record misses</Link>
          </p>
        </div>
      )}
      <button onClick={remove} className="button button-plain mt-auto">Remove watch</button>
    </>
  )
}

type NewWatch = { name: string; kinds: Kind[]; state: string | null; lga: string | null; points: LatLng[] | null; km: number | null }
type AddProps = {
  states: State[]; points: LatLng[]; setPoints: (p: LatLng[]) => void; km: number; setKm: (n: number) => void
  setArea: (a: { state: string; lga: string | null } | null) => void
  drawing: boolean; setDrawing: (d: boolean) => void; busy: boolean; cancel: () => void; save: (w: NewWatch) => void
}

function AddWatch({ states, points, setPoints, km, setKm, setArea, drawing, setDrawing, busy, cancel, save }: AddProps) {
  const [state, setState] = useState('')
  const [lga, setLga] = useState('')
  const [kinds, setKinds] = useState<Kind[]>([])
  const [typed, setTyped] = useState('')
  const pick = (s: string, l: string) => { setState(s); setLga(l); setArea(s ? { state: s, lga: l || null } : null) }
  const way = (draw: boolean) => { setDrawing(draw); setPoints([]); pick('', '') }
  const ready = drawing ? points.length > 0 : state !== ''
  const typedAt = typed.match(/^\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*$/)

  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault()
      if (!ready) return
      save({
        name: String(new FormData(e.currentTarget).get('name')), kinds,
        ...(drawing ? { state: null, lga: null, points, km } : { state, lga: lga || null, points: null, km: null }),
      })
    }}>
      <h1 className="text-2xl font-semibold">Add a watch</h1>
      <div className="flex rounded-md bg-raised p-1" role="group" aria-label="What to watch">
        {([[false, 'An area'], [true, 'A point or route']] as const).map(([draw, label]) => (
          <button key={label} type="button" aria-pressed={drawing === draw} onClick={() => way(draw)} className="min-h-11 grow cursor-pointer rounded font-semibold text-quiet aria-pressed:bg-ground aria-pressed:text-ink">{label}</button>
        ))}
      </div>
      {drawing ? (
        <>
          <p>Click the map. One click is a point. Keep clicking along the road for a route.</p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-quiet">{points.length === 0 ? 'No points yet' : points.length === 1 ? '1 point' : `${points.length} points, ${Math.round(routeKm(points))} km`}</span>
            <button type="button" disabled={!points.length} onClick={() => setPoints(points.slice(0, -1))} className="button button-plain">Undo point</button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
            <label className="grid gap-1">Or type latitude, longitude
              <input value={typed} onChange={(e) => setTyped(e.target.value)} className="field tabular-nums" />
            </label>
            <button type="button" disabled={!typedAt || points.length >= 12} onClick={() => { setPoints([...points, { lat: +typedAt![1], lng: +typedAt![2] }]); setTyped('') }} className="button button-plain">Add point</button>
          </div>
          <label className="grid gap-1">How far each side
            <select value={km} onChange={(e) => setKm(Number(e.target.value))} className="field">{[2, 5, 10, 20, 50].map((n) => <option key={n} value={n}>{n} km</option>)}</select>
          </label>
        </>
      ) : (
        <>
          <label className="grid gap-1">State
            <select value={state} onChange={(e) => pick(e.target.value, '')} className="field"><option value="">Choose a state</option>{states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select>
          </label>
          <label className="grid gap-1">Local government area
            <select value={lga} disabled={!state} onChange={(e) => pick(state, e.target.value)} className="field disabled:opacity-50"><option value="">All of them</option>{states.find((s) => s.code === state)?.lgas.map((l) => <option key={l}>{l}</option>)}</select>
          </label>
        </>
      )}
      <fieldset>
        <legend>Types. Leave empty for every type</legend>
        <div className="mt-1 grid grid-cols-2">
          {KINDS.map((k) => (
            <label key={k} className="flex min-h-10 cursor-pointer items-center gap-2">
              <input type="checkbox" className="size-5 accent-hazard" checked={kinds.includes(k)} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />{KIND_TEXT[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1">Name
        <input name="name" required maxLength={60} className="field" />
      </label>
      <button disabled={!ready || busy} className="button button-main">Save watch</button>
      <button type="button" onClick={cancel} className="button button-plain">Cancel</button>
    </form>
  )
}

const listeners = new Set<() => void>()
const answer = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission)

/** Asks only when you click, because browsers block sites that ask straight away. */
function ScreenAlerts() {
  const now = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), answer, () => 'unsupported')
  if (now === 'granted') return <p className="text-quiet">Alerts show on this computer while Fenceline is open in a tab.</p>
  if (now === 'denied') return <p className="text-quiet">This browser is blocking alerts from Fenceline. You can change that in its site settings.</p>
  if (now === 'unsupported') return null
  return <button onClick={() => Notification.requestPermission().then(() => listeners.forEach((l) => l()))} className="button button-plain">Show alerts on this computer</button>
}
