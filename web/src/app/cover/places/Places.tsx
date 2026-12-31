'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { removePlaceAction, savePlaceAction } from '@/app/actions'
import { useStream } from '@/app/desk/use-stream'
import { Corners, START_ZONE } from '@/components/Corners'
import { ZoneShape } from '@/components/Picture'
import type { Place } from '@/lib/guard'
import type { Camera } from '@/lib/types'
import { useAct } from '@/lib/use-act'

type Draft = Omit<Place, 'id' | 'camera'> & { id: number | null }
const time = (s: number) => (s < 60 ? `${s} seconds` : s === 60 ? '1 minute' : `${s / 60} minutes`)
const WAITS = [30, 60, 120, 300, 600, 900, 1800]
const STAYS = [3, 10, 30, 60, 120]
const NEW = { post: { stillAfter: 300, awayAfter: 300, stay: null }, stop: { stillAfter: null, awayAfter: null, stay: 10 } }

export function Places({ cameras, places }: { cameras: Camera[]; places: Place[] }) {
  const router = useRouter()
  const chosen = useSearchParams().get('camera')
  const camera = cameras.find((c) => c.id === chosen) ?? cameras[0]
  const canvas = useRef<HTMLCanvasElement>(null)
  const { state, replay } = useStream(canvas, camera.id, true)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { act, busy, error } = useAct()
  const open = (d: Draft | null) => { setDraft(d); setProblem(null) }
  const show = (id: string) => { open(null); router.replace(`/cover/places?camera=${id}`, { scroll: false }) }

  const choice = (label: string, key: 'stillAfter' | 'awayAfter' | 'stay', options: number[]) => (
    <label className="grid gap-1">{label}
      <select value={draft![key]!} onChange={(e) => setDraft({ ...draft!, [key]: Number(e.target.value) })} className="field">
        {[...new Set([...options, draft![key]!])].sort((a, b) => a - b).map((o) => <option key={o} value={o}>{time(o)}</option>)}
      </select>
    </label>
  )
  const group = (kind: 'post' | 'stop', title: string, none: string) => {
    const list = places.filter((p) => p.kind === kind)
    return (
      <section>
        <h2 className="text-xl font-semibold">{title}</h2>
        {!list.length && <p className="text-quiet">{none}</p>}
        <ul className="mt-2 grid gap-2">
          {list.map((p) => (
            <li key={p.id}>
              <button onClick={() => { if (p.cameraId !== camera.id) show(p.cameraId); open(p) }} aria-current={draft?.id === p.id || undefined}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-md bg-panel px-4 py-2 text-left hover:bg-raised aria-[current]:bg-raised">
                <span className="font-semibold">{p.name}</span><span className="underline">Change</span>
              </button>
            </li>
          ))}
        </ul>
        <button onClick={() => open({ id: null, cameraId: camera.id, kind, name: '', zone: START_ZONE, ...NEW[kind] })} className="button button-plain mt-3">
          {kind === 'post' ? 'Add a post' : 'Add a patrol stop'}
        </button>
      </section>
    )
  }

  return (
    <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <div>
        <select aria-label="Camera" value={camera.id} onChange={(e) => show(e.target.value)} className="field mb-3">
          {cameras.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="relative aspect-video overflow-hidden rounded-md bg-panel">
          <canvas ref={canvas} className="size-full" role="img" aria-label={`Footage from ${camera.name}`} />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
            {draft ? <ZoneShape zone={draft.zone} /> : places.filter((p) => p.cameraId === camera.id).map((p) => <ZoneShape key={p.id} zone={p.zone} />)}
          </svg>
          {draft && <Corners zone={draft.zone} onChange={(zone) => setDraft({ ...draft, zone })} />}
          {state !== 'playing' && !draft && (
            <div className="absolute inset-0 grid place-items-center bg-black/55 text-lg text-white">
              {state === 'ended' ? <button onClick={replay} className="button button-plain">Replay footage</button> : <p role="status">{state === 'offline' ? 'The camera is offline. Reconnecting.' : 'Connecting to the camera'}</p>}
            </div>
          )}
        </div>
      </div>
      {draft ? (
        <form className="grid content-start gap-4" onSubmit={(e) => {
          e.preventDefault()
          act(async () => {
            const { id, ...place } = draft
            const wrong = await savePlaceAction(id, place as Parameters<typeof savePlaceAction>[1])
            setProblem(wrong)
            if (!wrong) { setDraft(null); router.refresh() }
          })
        }}>
          <h2 className="text-xl font-semibold">{draft.id ? `Change ${places.find((p) => p.id === draft.id)?.name ?? 'it'}` : draft.kind === 'post' ? 'New post' : 'New patrol stop'}</h2>
          <label className="grid gap-1">Name<input value={draft.name} maxLength={60} required onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="field" /></label>
          {draft.kind === 'post' ? (
            <>
              {choice('Wake the guard if they don’t move for', 'stillAfter', WAITS)}
              {choice('Raise the alarm if the post is empty for', 'awayAfter', WAITS)}
            </>
          ) : choice('The guard must stay for', 'stay', STAYS)}
          {(problem ?? error) && <p role="alert" className="text-alarm">{problem ?? error}</p>}
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className="button button-main">{draft.kind === 'post' ? 'Save post' : 'Save stop'}</button>
            <button type="button" onClick={() => open(null)} className="button button-plain">Cancel</button>
            {draft.id && <button type="button" disabled={busy} onClick={() => {
              if (confirm(`Remove ${draft.name}? Old reports keep it.`)) act(async () => { await removePlaceAction(draft.id!); setDraft(null); router.refresh() })
            }} className="button button-plain">Remove</button>}
          </div>
        </form>
      ) : (
        <div className="grid content-start gap-8">
          {group('post', 'Posts', 'Draw around the place where a guard sits.')}
          {group('stop', 'Patrol stops', 'Draw around each place a guard must walk to.')}
        </div>
      )}
    </div>
  )
}
