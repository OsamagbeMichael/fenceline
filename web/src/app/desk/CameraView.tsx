'use client'

import { useEffect, useRef, useState } from 'react'
import { Corners, START_ZONE } from '@/components/Corners'
import { ZoneShape } from '@/components/Picture'
import { useDisplay } from '@/lib/display'
import type { Camera, Point } from '@/lib/types'
import { saveZoneAction } from '../actions'
import { useStream } from './use-stream'

export function CameraView({ camera, fromStart = false }: { camera: Camera; fromStart?: boolean }) {
  const [watch, setWatch] = useState(false) // someone saving data can still open the video
  const live = !useDisplay().lowData || watch
  const canvas = useRef<HTMLCanvasElement>(null)
  const { state, saving, replay } = useStream(canvas, camera.id, live)
  const rewind = useRef(fromStart)
  useEffect(() => {
    if (!rewind.current || (state !== 'playing' && state !== 'ended')) return
    rewind.current = false
    replay()
  }, [state, replay])
  const [zone, setZone] = useState(camera.zone)
  const [draft, setDraft] = useState<Point[] | null>(null) // not null while editing
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      const wrong = await saveZoneAction(camera.id, draft)
      setProblem(wrong)
      if (!wrong) {
        setZone(draft)
        setDraft(null)
      }
    } catch {
      setProblem('The zone wasn’t saved. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label={camera.name}>
      <div data-camera={camera.id} className="relative aspect-video overflow-hidden rounded-md bg-panel">
        <canvas ref={canvas} className="size-full" role="img" aria-label={`Footage from ${camera.name}`} />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          <ZoneShape zone={draft ?? zone} />
        </svg>
        {draft && <Corners zone={draft} onChange={setDraft} />}
        {!live && (
          <div className="absolute inset-0 grid place-items-center bg-panel">
            <button onClick={() => setWatch(true)} className="button button-plain">Show live video</button>
          </div>
        )}
        {live && state !== 'playing' && !draft && (
          <div className="absolute inset-0 grid place-items-center bg-black/55 text-lg text-white">
            {state === 'ended' ? (
              <button onClick={replay} className="button button-plain">Replay footage</button>
            ) : (
              <p role="status">{state === 'offline' ? 'Waiting for the camera. If it was asleep, this takes a moment.' : 'Connecting to the camera'}</p>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">{camera.name}</h1>
        {draft ? (
          <div className="flex gap-3">
            <button onClick={() => { setDraft(null); setProblem(null) }} className="button button-plain">Cancel</button>
            <button onClick={save} disabled={busy} className="button button-main">Save zone</button>
          </div>
        ) : (
          <button onClick={() => setDraft(zone.length ? zone : START_ZONE)} className="button button-plain">{zone.length ? 'Edit zone' : 'Add zone'}</button>
        )}
      </div>
      {problem && <p role="alert" className="mt-2 text-alarm">{problem}</p>}
      {live && !saving && state === 'playing' && (
        <p role="alert" className="mt-2 text-alarm">
          New alerts can’t reach the queue. They will be kept and sent when the database is back.
        </p>
      )}
    </section>
  )
}

/** A small live view of another camera. Click it to make it the large one. */
export function CameraTile({ camera, onOpen }: { camera: Camera; onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = !useDisplay().lowData
  const { state } = useStream(canvas, camera.id, live)
  return (
    <button onClick={onOpen} className="cursor-pointer rounded-md text-left hover:bg-raised">
      <span data-camera={camera.id} className="relative block aspect-video overflow-hidden rounded-md bg-panel">
        <canvas ref={canvas} className="size-full" />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden><ZoneShape zone={camera.zone} /></svg>
        {live && state !== 'playing' && (
          <span className="absolute inset-0 grid place-items-center bg-black/55 text-white">{state === 'ended' ? 'Footage ended' : state === 'offline' ? 'Offline' : 'Connecting'}</span>
        )}
      </span>
      <span className="block px-1 py-2 font-semibold">{camera.name}</span>
    </button>
  )
}
