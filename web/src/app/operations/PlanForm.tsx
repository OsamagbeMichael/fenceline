'use client'

import { useState } from 'react'
import type { Plan } from '@/lib/operation-rules'
import type { Agency } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { AGENCIES } from '@/lib/workflow'

/** The value a date field wants: this computer's time, without a time zone. */
const local = (iso: string) => {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

/** Used to plan an operation and to change one. `save` returns a problem in plain words, or null. */
export function PlanForm({ plan, button, warning, save, cancel }: { plan?: Plan; button: string; warning?: string; save: (plan: Plan) => Promise<string | null>; cancel: () => void }) {
  const [agencies, setAgencies] = useState<Agency[]>(plan?.agencies ?? [])
  const [lead, setLead] = useState<Agency | null>(plan?.lead ?? null)
  const [problem, setProblem] = useState<string | null>(null)
  const { act, busy, error } = useAct()
  const leader = lead && agencies.includes(lead) ? lead : agencies[0]

  return (
    <form className="mt-4 grid gap-5" onSubmit={(e) => {
      e.preventDefault()
      const f = new FormData(e.currentTarget)
      if (agencies.length < 2) return setProblem('Choose at least two agencies.')
      const starts = String(f.get('starts'))
      act(async () => {
        setProblem(await save({
          name: String(f.get('name')).trim(), goal: String(f.get('goal')).trim(), area: String(f.get('area')).trim(),
          // An untouched time stays exactly as it was, seconds included.
          startsAt: !starts ? null : plan?.startsAt && local(plan.startsAt) === starts ? plan.startsAt : new Date(starts).toISOString(),
          agencies, lead: leader,
        }))
      })
    }}>
      <label className="grid gap-1">Name<input name="name" required pattern=".*\S.*" maxLength={80} defaultValue={plan?.name} autoComplete="off" className="field" /></label>
      <label className="grid gap-1">Goal<textarea name="goal" required maxLength={300} rows={2} defaultValue={plan?.goal} className="field py-2" /></label>
      <label className="grid gap-1">Area<input name="area" required pattern=".*\S.*" maxLength={120} defaultValue={plan?.area} autoComplete="off" className="field" /></label>
      <label className="grid gap-1">Start, if you know it<input type="datetime-local" name="starts" defaultValue={plan?.startsAt ? local(plan.startsAt) : ''} className="field sm:w-auto sm:justify-self-start" /></label>
      <fieldset>
        <legend>Agencies</legend>
        <div className="mt-1 grid gap-x-6 sm:grid-cols-2">
          {AGENCIES.map((a) => (
            <label key={a} className="flex min-h-11 cursor-pointer items-center gap-3">
              <input
                type="checkbox" checked={agencies.includes(a)} className="size-5 accent-hazard"
                onChange={(e) => { setProblem(null); setAgencies(AGENCIES.filter((x) => (x === a ? e.target.checked : agencies.includes(x)))) }}
              />
              {a}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1">Who leads
        <select value={leader ?? ''} disabled={!leader} onChange={(e) => setLead(e.target.value as Agency)} className="field sm:w-auto sm:justify-self-start disabled:opacity-50">
          {!leader && <option value="">Choose the agencies first</option>}
          {agencies.map((a) => <option key={a}>{a}</option>)}
        </select>
      </label>
      {warning && <p>{warning}</p>}
      {(error ?? problem) && <p role="alert" className="text-alarm">{error ?? problem}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className="button button-main">{button}</button>
        <button type="button" onClick={cancel} className="button button-plain">Cancel</button>
      </div>
    </form>
  )
}
