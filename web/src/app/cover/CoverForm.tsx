'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { CoverSettings } from '@/lib/cover-rules'
import { useAct } from '@/lib/use-act'
import { askNowAction, saveCoverAction } from '../actions'

const seconds = (s: number) => (s < 60 ? `${s} seconds` : s === 60 ? '1 minute' : `${s / 60} minutes`)

export function CoverForm({ settings, hasStops }: { settings: CoverSettings; hasStops: boolean }) {
  const router = useRouter()
  const { act, busy, error } = useAct()
  const [message, setMessage] = useState<string | null>(null)
  const choose = (name: string, label: string, value: number, options: number[], text: (n: number) => string) => (
    <label className="grid gap-1">{label}
      <select name={name} defaultValue={value} className="field">{options.map((o) => <option key={o} value={o}>{text(o)}</option>)}</select>
    </label>
  )
  return (
    <form className="mt-4 grid gap-4" onSubmit={(e) => {
      e.preventDefault()
      const f = new FormData(e.currentTarget)
      act(async () => {
        setMessage(null)
        const problem = await saveCoverAction({
          commanderAfter: Number(f.get('commander')), commissionerAfter: Number(f.get('commissioner')), checkEvery: Number(f.get('check')) || null, patrolEvery: hasStops ? Number(f.get('patrol')) || null : settings.patrolEvery,
          nightFrom: String(f.get('from')) || null, nightTo: String(f.get('to')) || null,
        })
        setMessage(problem ?? 'Saved.')
        router.refresh()
      })
    }}>
      {choose('commander', 'Call the commander after', settings.commanderAfter, [30, 60, 120, 300], seconds)}
      {choose('commissioner', 'Call the commissioner after', settings.commissionerAfter, [60, 120, 300, 600], seconds)}
      {choose('check', 'Ask the guard if they’re awake', settings.checkEvery ?? 0, [0, 10, 20, 30, 60], (n) => (n ? `About every ${n} minutes, at random` : 'Never'))}
      {hasStops && choose('patrol', 'The guard walks the patrol', settings.patrolEvery ?? 0, [0, 15, 30, 60, 120], (n) => (n ? `Every ${n < 60 ? `${n} minutes` : n === 60 ? 'hour' : '2 hours'}` : 'Never'))}
      <fieldset>
        <legend>Someone must be on shift</legend>
        <div className="mt-1 grid grid-cols-2 gap-3">
          <label className="grid gap-1">From<input type="time" name="from" defaultValue={settings.nightFrom ?? ''} className="field" /></label>
          <label className="grid gap-1">To<input type="time" name="to" defaultValue={settings.nightTo ?? ''} className="field" /></label>
        </div>
      </fieldset>
      {(error ?? message) && <p role="status" className={error ? 'text-alarm' : 'font-semibold'}>{error ?? message}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className="button button-main">Save cover</button>
        <button type="button" disabled={busy} onClick={() => act(async () => {
          const n = await askNowAction()
          setMessage(n ? `Awake check sent to ${n === 1 ? '1 guard' : `${n} guards`}.` : 'No guard is on shift, or they already have a check waiting.')
        })} className="button button-plain">Send an awake check now</button>
      </div>
    </form>
  )
}
