'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Picture } from '@/components/Picture'
import { incidentTitle, placeText } from '@/lib/describe'
import { speak, useDisplay } from '@/lib/display'
import { flush, openOutbox, type Tap, withTaps } from '@/lib/outbox'
import { dayAndClock } from '@/lib/time'
import type { Incident } from '@/lib/types'
import { canMove, OUTCOMES, STATUS_TEXT } from '@/lib/workflow'

type Data = { unit: string; incidents: Incident[] }

function load<T>(key: string, empty: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? empty
  } catch {
    return empty
  }
}
const keep = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch { /* storage is full or off: it still works while the page is open */ }
}

export function UnitPhone({ userId }: { userId: number }) {
  // Saved per person, so taps can't be sent under someone else's name on a shared phone.
  const [DATA, TAPS] = [`fenceline-unit-${userId}`, `fenceline-taps-${userId}`]
  const [data, setData] = useState<Data | null>(null)
  const [taps, setTaps] = useState<Tap[]>([])
  const [online, setOnline] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | ''>('')
  const { voice, lowData } = useDisplay()
  const outbox = useRef<ReturnType<typeof openOutbox> | null>(null)
  const sending = useRef(false)

  const sync = useCallback(async () => {
    if (sending.current || !outbox.current) return
    sending.current = true
    try {
      const { settled, refused } = await flush(outbox.current.read(), async (tap) => {
        try {
          const r = await fetch('/api/unit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tap), signal: AbortSignal.timeout(8000) })
          // Wi-Fi sign-in pages answer "200" to anything, so only our own words count.
          const { answer } = await r.json()
          return answer === 'saved' ? 'done' : answer === 'refused' ? 'refused' : 'no signal'
        } catch {
          return 'no signal'
        }
      })
      outbox.current.remove(settled)
      if (refused.length) setMessage('Control had already updated that incident, so your tap wasn’t used.')
      const response = await fetch('/api/unit', { signal: AbortSignal.timeout(8000) })
      if (response.status === 401) return window.location.reload()
      if (!response.ok) throw new Error()
      const fresh = (await response.json()) as Data
      setData(fresh)
      keep(DATA, fresh)
      setOnline(true)
    } catch {
      setOnline(false)
    } finally {
      setTaps(outbox.current.read())
      sending.current = false
    }
  }, [DATA])

  const latest = useRef(sync)
  useEffect(() => { latest.current = sync }, [sync])
  useEffect(() => {
    outbox.current = openOutbox(localStorage, TAPS)
    setTaps(outbox.current.read())
    setData(load<Data | null>(DATA, null))
    const now = () => latest.current()
    const first = setTimeout(now, 0)
    const timer = setInterval(now, lowData ? 15_000 : 4000)
    addEventListener('online', now)
    // Keeps the page itself on the phone, so it opens with no signal. Only in the finished build.
    if (process.env.NODE_ENV === 'production') navigator.serviceWorker?.register('/sw.js').catch(() => {})
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      removeEventListener('online', now)
    }
  }, [DATA, TAPS, lowData])

  const all = (data?.incidents ?? []).map((i) => withTaps(i, taps))
  const job = all.find((i) => i.status !== 'closed')
  const spoken = useRef<number | null>(null)
  useEffect(() => {
    if (job && voice && spoken.current !== job.id) speak(`New job. ${incidentTitle(job)}, ${placeText(job)}.`)
    spoken.current = job?.id ?? null
  }, [job, voice])

  function tap(to: Tap['to']) {
    // A second tap in a double tap finds the first already saved, so the step is no longer possible.
    if (!job || !outbox.current || !canMove(withTaps(job, outbox.current.read()).status, to)) return
    setMessage(null)
    outbox.current.add({ key: crypto.randomUUID(), id: job.id, to, doneAt: new Date().toISOString(), ...(to === 'closed' && { outcome }) })
    setTaps(outbox.current.read())
    setOutcome('')
  }
  // Send as soon as there is something to send.
  useEffect(() => { if (taps.length) latest.current() }, [taps.length])

  function share() {
    navigator.geolocation?.getCurrentPosition(
      async ({ coords }) => {
        try {
          const r = await fetch('/api/unit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: 'position', lat: coords.latitude, lng: coords.longitude }) })
          setMessage(r.ok ? 'Control can see where you are.' : 'That place is outside Nigeria, so it wasn’t sent.')
        } catch {
          setMessage('No signal. Try again later.')
        }
      },
      () => setMessage('Your phone didn’t share its position.'),
    )
  }

  if (!data) return <main className="mx-auto max-w-xl px-4" aria-busy="true">{online ? <div className="h-96 rounded-md bg-panel" /> : <p role="alert">No signal yet. Trying again.</p>}</main>
  return (
    <main className="mx-auto max-w-xl px-4 pb-8">
      {(!online || taps.length > 0) && (
        <p role="status" className="mb-4 rounded-md bg-raised px-4 py-3 font-semibold">
          {online ? 'Sending' : 'No signal.'}{!online && (taps.length ? ` ${taps.length} ${taps.length === 1 ? 'update' : 'updates'} saved on this phone.` : ' You can keep working.')}
        </p>
      )}
      {message && <p role="status" className="mb-4 rounded-md bg-raised px-4 py-3">{message}</p>}
      {job ? (
        <article>
          <p className="text-lg">{data.unit}, {STATUS_TEXT[job.status].toLowerCase()}</p>
          <h1 className="text-3xl font-semibold">{incidentTitle(job)}</h1>
          <p className="mt-1 text-lg">{placeText(job)}</p>
          <p className="text-quiet tabular-nums">{job.reference}, {dayAndClock(job.seenAt ?? job.createdAt)}</p>
          {job.summary && <p className="mt-4 text-lg wrap-anywhere">{job.summary}</p>}
          {job.alertId && <div className="mt-4"><Picture src={`/api/snapshot/${job.alertId}`} alt="What the camera saw" box={job.box!} zone={job.zone!} /></div>}
          <div className="mt-5 grid gap-3">
            {job.status === 'dispatched' && <button onClick={() => tap('arrived')} className="button button-main min-h-14 text-lg">I have arrived</button>}
            {job.status === 'arrived' && (
              <>
                <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className="field min-h-14 text-lg">
                  <option value="" disabled>What happened?</option>
                  {OUTCOMES.map((o) => <option key={o}>{o}</option>)}
                </select>
                <button disabled={!outcome} onClick={() => tap('closed')} className="button button-main min-h-14 text-lg">Close incident</button>
              </>
            )}
            {job.guessed && <p className="font-semibold">Nobody gave an exact place. Ask control before you follow the directions.</p>}
            {job.lat !== null && <a href={`https://www.openstreetmap.org/directions?to=${job.lat}%2C${job.lng}`} target="_blank" rel="noreferrer" className="button button-plain min-h-14 text-lg">Directions</a>}
          </div>
        </article>
      ) : (
        <div className="py-12 text-center">
          <h1 className="text-3xl font-semibold">{data.unit} is free</h1>
          <p className="mt-2 text-quiet">A job appears here when control sends you.</p>
        </div>
      )}
      <button onClick={share} className="button button-plain mt-3 min-h-14 w-full text-lg">Share where I am, once</button>
    </main>
  )
}
