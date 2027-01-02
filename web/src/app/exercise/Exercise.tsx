'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useDisplay, speak } from '@/lib/display'
import { km, nearest } from '@/lib/geo'
import { minutes, STEPS, stepTimes } from '@/lib/timeline'
import type { Incident, LogEntry, Unit } from '@/lib/types'
import { OUTCOMES } from '@/lib/workflow'
import {
  confirmAlertAction, dismissAlertAction, moveIncidentAction, reportMissedAction, startExerciseAction,
} from '../actions'
import type { Site, Weather } from './site'
import { type Seen, useLookout } from './use-lookout'

type Data = {
  alert: { id: number; state: 'pending' | 'confirmed' | 'dismissed'; createdAt: string } | null
  incident: Incident | null
  log: LogEntry[]
  units: Unit[]
  now: string
}
type Phase = 'ready' | 'approach' | 'missed' | 'alert' | 'dismissed' | 'sent' | 'acknowledged' | 'dispatched' | 'arrived' | 'closed'

const WEATHER: [Weather, string][] = [['day', 'Day'], ['night', 'Night'], ['rain', 'Rainy night']]
const MISSED_AFTER = 16 // seconds in the yard without an alert

export function Exercise() {
  const { voice } = useDisplay()
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const monitor = useRef<HTMLCanvasElement>(null)
  const site = useRef<Site | null>(null)

  const [weather, setWeather] = useState<Weather>('night')
  const [auto, setAuto] = useState(true)
  const [run, setRun] = useState<{ after: number; incident: number | null } | null>(null)
  const [data, setData] = useState<Data | null>(null)
  const [late, setLate] = useState(false)
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>('Suspect detained')
  const [error, setError] = useState<string | null>(null)
  const [broken, setBroken] = useState(false)
  const [skew, setSkew] = useState(0) // how far this computer's clock is from the server's
  const busy = useRef(false)
  const current = useRef<typeof run>(null) // so an answer about the last run can't show up in this one

  const phase: Phase = !run ? 'ready'
    : data?.incident ? data.incident.status
    : data?.alert?.state === 'pending' ? 'alert'
    : data?.alert?.state === 'dismissed' ? 'dismissed'
    : late ? 'missed' : 'approach'

  const paintMonitor = useCallback((picture: HTMLCanvasElement, seen: Seen[]) => {
    const screen = monitor.current
    if (!screen) return
    const pen = screen.getContext('2d')!
    pen.drawImage(picture, 0, 0, screen.width, screen.height)
    for (const { box, inZone } of seen) {
      pen.strokeStyle = inZone ? '#ff5236' : '#ffffff'
      pen.lineWidth = 4
      pen.strokeRect(box[0] * screen.width, box[1] * screen.height, (box[2] - box[0]) * screen.width, (box[3] - box[1]) * screen.height)
    }
  }, [])
  const { link, saving, isFree, look, restart } = useLookout(paintMonitor)

  // ---- The 3D site. Loaded on its own, because three.js is large.
  useEffect(() => {
    let gone = false
    let made: Site | null = null
    const watcher = new ResizeObserver(([entry]) => made?.resize(entry.contentRect.width, entry.contentRect.height))
    import('./site').then(({ Site }) => {
      if (gone || !view.current || !stage.current) return
      made = new Site(view.current, matchMedia('(prefers-reduced-motion: reduce)').matches)
      site.current = made
      watcher.observe(stage.current)
      let last = 0
      made.onFrame = () => {
        // Ten looks a second is plenty for someone walking.
        if (performance.now() - last < 100 || !isFree()) return
        const picture = document.createElement('canvas')
        picture.width = 960
        picture.height = 540
        if (made!.capture(picture)) {
          last = performance.now()
          look(picture)
        }
      }
    }).catch(() => setBroken(true))
    return () => {
      gone = true
      watcher.disconnect()
      made?.dispose()
      site.current = null
    }
  }, [isFree, look])

  useEffect(() => site.current?.setWeather(weather), [weather])

  // ---- What the server says has happened
  const refresh = useCallback(async () => {
    if (!run || current.current !== run) return
    const response = await fetch(`/api/exercise?after=${run.after}&incident=${run.incident ?? ''}`)
    if (response.status === 401) return window.location.reload()
    if (!response.ok) return
    const fresh = (await response.json()) as Data
    if (current.current !== run) return
    setSkew(Date.parse(fresh.now) - Date.now())
    setData(fresh)
  }, [run])
  useEffect(() => {
    if (!run) return
    const timer = setInterval(() => {
      refresh().catch(() => {})
      setLate((site.current?.inYard ?? 0) > MISSED_AFTER)
    }, 500)
    return () => clearInterval(timer)
  }, [run, refresh])

  // ---- Doing things. Every button here is the real action used on the other pages.
  const act = useCallback(async (work: () => Promise<unknown>) => {
    if (busy.current) return
    busy.current = true
    setError(null)
    try {
      if ((await work()) === false) setError('That step was already done.')
      await refresh()
    } catch {
      setError('That didn’t save. Try again.')
    } finally {
      busy.current = false
    }
  }, [refresh])

  const { incident, alert } = data ?? {}
  const unit = incident?.lat != null && data ? nearest(data.units.filter((u) => u.kind === 'patrol'), { lat: incident.lat, lng: incident.lng! }) : null

  const step = useCallback(() => act(async () => {
    if (phase === 'alert') return confirmAlertAction(alert!.id)
    if (phase === 'missed') return setRun((current.current = { after: run!.after, incident: await reportMissedAction() }))
    if (phase === 'sent') return moveIncidentAction({ id: incident!.id, to: 'acknowledged' })
    if (phase === 'acknowledged' && unit) return moveIncidentAction({ id: incident!.id, to: 'dispatched', unitId: unit.id })
    if (phase === 'arrived') return moveIncidentAction({ id: incident!.id, to: 'closed', outcome })
  }), [act, phase, alert, incident, unit, outcome, run])

  async function start() {
    await act(async () => {
      current.current = null
      const after = await startExerciseAction()
      restart()
      setData(null)
      setLate(false)
      site.current?.reset()
      site.current?.approach()
      setRun((current.current = { after, incident: null }))
    })
  }

  // ---- The film follows the facts: each new phase plays its scene once.
  const incidentId = incident?.id
  useEffect(() => {
    const film = site.current
    if (!film) return
    if (phase === 'alert') film.alert()
    if (phase === 'dismissed') film.leave()
    if (phase === 'sent') film.shot('camera')
    if (phase === 'acknowledged') film.shot('room')
    if (phase === 'arrived') film.arrive()
    if (phase === 'closed') film.close()
    if (phase === 'dispatched') {
      film.dispatch().then(() => moveIncidentAction({ id: incidentId!, to: 'arrived', detail: 'Practice unit' })).catch(() => setError('The arrival didn’t save.'))
    }
  }, [phase, incidentId])

  const caption: Record<Phase, string> = {
    ready: 'A quiet yard. One camera is watching it.',
    approach: 'Someone comes through a gap in the fence.',
    missed: 'The AI hasn’t raised an alert. Report this one by hand.',
    alert: 'The AI saw a person in the yard. It can’t act, only ask.',
    dismissed: 'Dismissed. No unit was sent.',
    sent: `${incident?.reference} is with the commander.`,
    acknowledged: unit && incident?.lat != null
      ? `${unit.name} is the nearest free unit, ${km(unit, { lat: incident.lat, lng: incident.lng! }).toFixed(1)} km away.`
      : 'No patrol unit is free. Close another incident first.',
    dispatched: `${incident?.unit} is on the way. The drone keeps the person in sight.`,
    arrived: 'The unit is on site.',
    closed: `Closed: ${incident?.outcome}. Every step is in the log.`,
  }
  const line = caption[phase]
  useEffect(() => { if (voice && phase !== 'ready') speak(line) }, [voice, phase, line])

  // ---- Play it for me. The ref keeps the timer from starting over each time fresh data arrives.
  const latest = useRef(step)
  useEffect(() => { latest.current = step }, [step])
  useEffect(() => {
    const wait = ({ alert: 5200, missed: 2500, sent: 3400, acknowledged: 4200, arrived: 6500 } as Partial<Record<Phase, number>>)[phase]
    if (!auto || !wait) return
    const timer = setInterval(() => latest.current(), wait) // repeats, in case a unit only frees up later
    return () => clearInterval(timer)
  }, [auto, phase])

  const button = ({
    alert: 'Confirm alert', missed: 'Report by hand', sent: 'Acknowledge', acknowledged: unit ? `Send ${unit.name}` : 'Send unit', arrived: 'Close incident',
  } as Partial<Record<Phase, string>>)[phase]
  const over = phase === 'closed' || phase === 'dismissed'

  return (
    <main className="grid grow gap-4 px-4 pb-4 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <h1 className="sr-only">Exercise</h1>
      <div ref={stage} className="relative min-h-[46dvh] overflow-hidden rounded-md bg-black lg:min-h-0">
        <canvas ref={view} className="absolute inset-0 size-full" role="img" aria-label={`3D practice site. ${line}`} />
        {broken && <p role="alert" className="absolute inset-0 grid place-items-center px-6 text-center">This browser can’t draw the 3D site. The Cameras page works without it.</p>}
        <div role="radiogroup" aria-label="Weather" className="absolute top-3 left-3 flex rounded-md bg-black/60 p-1 text-white">
          {WEATHER.map(([key, label]) => (
            <button
              key={key} role="radio" aria-checked={weather === key} onClick={() => setWeather(key)}
              className="min-h-11 cursor-pointer rounded px-3 font-semibold hover:bg-white/15 aria-checked:bg-white aria-checked:text-black"
            >
              {label}
            </button>
          ))}
        </div>
        <p aria-live="polite" className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent px-5 pt-14 pb-5 text-xl font-semibold text-balance text-white sm:text-2xl">
          {line}
        </p>
      </div>

      <section aria-label="Response" className="flex flex-col gap-4 lg:min-h-0 lg:overflow-y-auto">
        <div>
          <div className="relative aspect-video overflow-hidden rounded-md bg-panel">
            <canvas ref={monitor} width={640} height={360} className="size-full" role="img" aria-label="What the site’s security camera sees" />
            {link !== 'ready' && (
              <p role="status" className="absolute inset-0 grid place-items-center bg-panel px-4 text-center text-quiet">
                {link === 'offline' ? 'Waiting for the AI. If it was asleep, this takes a moment.' : 'Connecting to the AI'}
              </p>
            )}
          </div>
          <p className="mt-1.5 text-quiet">The camera’s view, as the AI sees it</p>
        </div>
        {!saving && <p role="alert" className="text-alarm">Alerts can’t be saved right now. They will be sent when the database is back.</p>}

        <Clock alert={alert} incident={incident ?? null} log={data?.log ?? []} skew={skew} />

        <div className="grid gap-3 max-lg:order-first lg:mt-auto">
          {error && <p role="alert" className="text-alarm">{error}</p>}
          {!auto && phase === 'arrived' && (
            <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className="field">
              {OUTCOMES.map((o) => <option key={o}>{o}</option>)}
            </select>
          )}
          {!auto && phase === 'alert' && (
            <button onClick={() => act(() => dismissAlertAction(alert!.id))} className="button button-plain">Dismiss alert</button>
          )}
          {!auto && button && <button onClick={step} disabled={phase === 'acknowledged' && !unit} className="button button-main">{button}</button>}
          {(phase === 'ready' || over) && (
            <button onClick={start} disabled={link !== 'ready' || broken} className="button button-main">{over ? 'Run it again' : 'Start the exercise'}</button>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="size-5 accent-hazard" />
            Make the decisions for me
          </label>
        </div>
      </section>
    </main>
  )
}

/** Counts from the moment the camera saw the person to the moment the unit arrived. */
function Clock({ alert, incident, log, skew }: { alert?: Data['alert']; incident: Incident | null; log: LogEntry[]; skew: number }) {
  const [now, setNow] = useState(0)
  const start = incident?.seenAt ?? incident?.createdAt ?? alert?.createdAt
  const times = incident ? stepTimes(incident, log) : STEPS.map((_, i) => (alert && i === 0 ? 0 : null))
  const arrived = times[4]
  const running = Boolean(start) && arrived === null && alert?.state !== 'dismissed'
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [running])
  const seconds = arrived ?? (running && now ? Math.max(0, (now + skew - Date.parse(start!)) / 1000) : 0)
  return (
    <div>
      <p className="text-5xl font-semibold tabular-nums">{minutes(seconds)}</p>
      <p className="text-quiet">From first sight to arrival. Travel is sped up.</p>
      <ol className="mt-3 grid gap-1">
        {STEPS.map(({ key, label }, i) => (
          <li key={key} className={`flex justify-between ${times[i] === null ? 'text-quiet' : 'font-semibold'}`}>
            {label}
            <span className="tabular-nums">{times[i] === null ? '' : minutes(times[i])}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
