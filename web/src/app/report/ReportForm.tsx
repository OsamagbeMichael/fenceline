'use client'

import { useActionState, useEffect, useRef, useState } from 'react'
import { TIP_TEXT } from '@/lib/describe'
import { checkReport, type ReportState, sendDanger, sendReport } from '../actions'

export function ReportForm({ states, practice }: { practice: boolean; states: { code: string; name: string }[] }) {
  const [written, action, sending] = useActionState(sendReport, null)
  const [tapped, setTapped] = useState<ReportState>(null)
  const tapping = useRef(false)
  const [locating, setLocating] = useState(false)
  const sent = written?.code ?? tapped?.code
  const [code, setCode] = useState('')
  const [areas, setAreas] = useState<string[]>([])

  useEffect(() => {
    if (!code) return
    let stale = false
    fetch(`/geo/lga/${code}.json`).then((r) => r.json())
      .then((d) => { if (!stale) setAreas(d.features.map((f: { properties: { name: string } }) => f.properties.name).sort()) })
      .catch(() => {}) // the area can still be typed
    return () => { stale = true }
  }, [code])

  async function danger() {
    if (tapping.current) return // the second tap of a double tap comes before the button greys out
    tapping.current = true
    setLocating(true)
    setTapped(null)
    try {
      setTapped(await sendDanger(practice ? null : await position()))
    } catch {
      setTapped({ error: 'We couldn’t send your position. Call 112.' })
    } finally {
      tapping.current = false
      setLocating(false)
    }
  }

  if (sent) {
    return (
      <div role="status" className="mt-8">
        <h2 className="text-xl font-semibold">Thank you. Your report was sent.</h2>
        <p className="mt-3">Your code</p>
        <p className="text-5xl font-semibold tabular-nums">{sent}</p>
        <p className="mt-3">Write it down. It’s the only way to check on this report.</p>
        <Check />
      </div>
    )
  }
  return (
    <>
      <button onClick={danger} disabled={locating} className="button mt-6 min-h-14 w-full bg-alarm text-lg text-white enabled:hover:opacity-90">
        {locating ? 'Sending' : 'I’m in danger, send my location'}
      </button>
      {practice && <p className="mt-2 text-quiet">Practice sends an invented place, never yours.</p>}
      {tapped?.error && <p role="alert" className="mt-2 text-alarm">{tapped.error}</p>}
      <form action={action} className="mt-8 grid gap-5">
        <label className="grid gap-1">What is happening?
          <select name="kind" required defaultValue="" className="field">
            <option value="" disabled>Choose one</option>
            {Object.entries(TIP_TEXT).map(([kind, text]) => <option key={kind} value={kind}>{text}</option>)}
          </select>
        </label>
        <label className="grid gap-1">State
          <select name="state" required value={code} onChange={(e) => setCode(e.target.value)} className="field">
            <option value="" disabled>Choose one</option>
            {states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1">Local government area
          <input name="lga" list="areas" maxLength={60} autoComplete="off" className="field" />
          <datalist id="areas">{areas.map((a) => <option key={a} value={a} />)}</datalist>
        </label>
        <label className="grid gap-1">What did you see, and where?
          <textarea name="body" required maxLength={1000} rows={5} className="field py-2" />
        </label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px]" />
        {written?.error && <p role="alert" className="text-alarm">{written.error}</p>}
        <button disabled={sending} className="button button-main">Send report</button>
        <p className="text-quiet">We don’t ask for your name or number, and we don’t store them.</p>
      </form>
      <details className="mt-8"><summary className="cursor-pointer py-2 font-semibold">Check a report you sent</summary><Check /></details>
    </>
  )
}

function position(): Promise<{ lat: number; lng: number; within: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser has no position'))
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, within: coords.accuracy }),
      reject, { enableHighAccuracy: true, timeout: 15_000 },
    )
  })
}

function Check() {
  const [answer, action, busy] = useActionState(checkReport, null)
  return (
    <form action={action} className="mt-4 flex flex-wrap items-end gap-3">
      <label className="grid grow gap-1">Your code<input name="code" inputMode="numeric" maxLength={9} required className="field tabular-nums" /></label>
      <button disabled={busy} className="button button-plain">Check report</button>
      {answer && <p role="status" className="w-full font-semibold">{answer}</p>}
    </form>
  )
}
