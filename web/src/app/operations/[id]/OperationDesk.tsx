'use client'

import Link from 'next/link'
import { useState } from 'react'
import { incidentTitle, logText, placeText } from '@/lib/describe'
import { useDisplay } from '@/lib/display'
import { blocked, NEXT_STAGE, type Stage } from '@/lib/operation-rules'
import type { Operation } from '@/lib/operations'
import { dayAndClock } from '@/lib/time'
import type { Agency, Incident, LogEntry, Unit } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { STATUS_TEXT } from '@/lib/workflow'
import { agreeOperationAction, changePlanAction, moveOperationAction, operationIncidentAction, operationUnitAction } from '../../actions'
import { PlanForm } from '../PlanForm'
import { OperationMap } from './OperationMap'

export type Data = { operation: Operation; history: LogEntry[]; units: Unit[]; incidents: Incident[]; freeUnits: Unit[]; freeIncidents: Incident[] }
const when = (iso: string) => dayAndClock(iso).slice(0, -3) // seconds don't matter here
const FIRST = 8

export function OperationDesk({ id, first, mayChange }: { id: number; first: Data; mayChange: boolean }) {
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Data>(`/api/operations/${id}`, first, lowData ? 12_000 : 3000)
  const [open, setOpen] = useState<'edit' | 'end' | null>(null)
  const [answering, setAnswering] = useState<Agency | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const { act, busy, error } = useAct()

  const { operation: o, history, units, incidents } = data
  // The plan as it was when the form opened, so a change by someone else can't be overwritten without a warning.
  const [editing, setEditing] = useState(o)
  const may = mayChange && o.stage !== 'Ended'
  const next = NEXT_STAGE[o.stage]
  const wait = next && blocked(o.stage, next.to, o.agencies)
  const agreed = o.agencies.filter((a) => a.agreedBy).map((a) => a.agency)
  const joinable = data.freeUnits.filter((u) => agreed.includes(u.agency))

  /** Saves, shows any problem, and always loads the latest. */
  const save = (work: () => Promise<string | null>, then?: () => void) => act(async () => {
    const said = await work()
    setProblem(said)
    if (!said) then?.()
    await refresh()
  })
  const move = (to: Stage, result: string | null) => save(() => moveOperationAction(id, o.version, to, result), () => setOpen(null))

  if (open === 'edit') {
    return (
      <main className="mx-auto max-w-2xl px-4 pb-8 sm:px-6">
        <h1 className="text-2xl font-semibold">Change {editing.name}</h1>
        <PlanForm
          plan={{ ...editing, agencies: editing.agencies.map((a) => a.agency) }} button="Save the plan" warning="If you change the goal, area, start or lead, every agency has to agree again."
          save={async (plan) => {
            const said = await changePlanAction(id, editing.version, plan)
            await refresh()
            if (!said) { setProblem(null); setOpen(null) }
            return said && `${said} Press Cancel to see the latest.`
          }}
          cancel={() => setOpen(null)}
        />
      </main>
    )
  }
  return (
    <main className="px-4 pb-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold wrap-anywhere">{o.name}</h1>
          <p className="text-quiet wrap-anywhere">
            {o.area}. {o.stage}{o.endedAt ? ` ${when(o.endedAt)}` : o.startsAt && o.stage !== 'Active' ? `, starts ${when(o.startsAt)}` : ''}{o.practice && ', practice'}
          </p>
        </div>
        {may && (
          <div className="flex flex-wrap gap-3">
            <button onClick={() => { setEditing(o); setOpen('edit') }} className="button button-plain">Change the plan</button>
            {open !== 'end' && <button onClick={() => setOpen('end')} className="button button-plain">End operation</button>}
            {next && open !== 'end' && <button onClick={() => move(next.to, null)} disabled={busy || !!wait} className="button button-main">{next.button}</button>}
          </div>
        )}
      </div>
      <p className="mt-3 text-lg wrap-anywhere">{o.goal}</p>
      {o.result && <p className="mt-1 wrap-anywhere"><strong>Result:</strong> {o.result}</p>}
      {may && wait && <p className="mt-1 font-semibold">{wait}</p>}
      {lost && <p role="alert" className="mt-2 text-alarm">Connection lost. This may be out of date.</p>}
      {(error ?? problem) && <p role="alert" className="mt-2 text-alarm">{error ?? problem}</p>}
      {may && open === 'end' && (
        <form className="mt-4 grid max-w-2xl gap-3" onSubmit={(e) => { e.preventDefault(); move('Ended', String(new FormData(e.currentTarget).get('result')).trim()) }}>
          <label className="grid gap-1">What was the result?<textarea name="result" required autoFocus maxLength={500} rows={2} className="field py-2" /></label>
          <p>This can’t be undone. Its units become free for other operations.</p>
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className="button button-main">End operation</button>
            <button type="button" onClick={() => setOpen(null)} className="button button-plain">Keep it open</button>
          </div>
        </form>
      )}

      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
          {units.length + incidents.filter((i) => i.lat !== null).length > 0 && <OperationMap units={units} incidents={incidents} />}
          <section>
            <h2 className="text-lg font-semibold">Incidents</h2>
            <ul className="mt-1">
              {incidents.map((i) => (
                <li key={i.id} className="flex min-h-12 items-center justify-between gap-3">
                  <Link href={`/command?incident=${i.id}`} className="underline decoration-line underline-offset-4 hover:decoration-ink">{incidentTitle(i)}, {placeText(i)}</Link>
                  <span className="flex items-center gap-3"><span className="text-quiet">{STATUS_TEXT[i.status]}</span>
                    {may && <button disabled={busy} onClick={() => save(() => operationIncidentAction(id, o.version, i.id, false))} aria-label={`Take out ${i.reference}`} className="button button-plain">Take out</button>}
                  </span>
                </li>
              ))}
            </ul>
            {incidents.length === 0 && (!may || data.freeIncidents.length === 0) && <p className="text-quiet">None.</p>}
            {may && data.freeIncidents.length > 0 && (
              <Add label="Incident" busy={busy} button="Add incident" options={data.freeIncidents.map((i) => [String(i.id), `${incidentTitle(i)}, ${placeText(i)}, ${i.reference}`])} add={(key) => save(() => operationIncidentAction(id, o.version, Number(key), true))} />
            )}
          </section>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
          <section>
            <h2 className="text-lg font-semibold">Agencies</h2>
            <ul className="mt-1">
              {o.agencies.map((a) => (
                <li key={a.agency} className="py-1.5">
                  <div className="flex min-h-11 items-center justify-between gap-3">
                    <span>{a.agency}{a.agency === o.lead && ', leads'}</span>
                    {a.agreedBy ? <span className="text-right text-quiet wrap-anywhere">Agreed by {a.agreedBy}, {when(a.agreedAt!)}</span>
                      : may && answering !== a.agency ? <button onClick={() => setAnswering(a.agency)} className="button button-plain" aria-label={`${a.agency} agreed`}>They agreed</button>
                      : <span className="font-semibold">{o.stage === 'Ended' ? 'Hadn’t agreed to this plan' : 'Waiting'}</span>}
                  </div>
                  {may && !a.agreedBy && answering === a.agency && (
                    <form className="mt-1 flex flex-wrap items-end gap-3" onSubmit={(e) => {
                      e.preventDefault()
                      const by = String(new FormData(e.currentTarget).get('by')).trim()
                      save(() => agreeOperationAction(id, o.version, a.agency, by), () => setAnswering(null))
                    }}>
                      <label className="grid min-w-0 grow gap-1">Who agreed?<input name="by" required autoFocus pattern=".*\S.*" maxLength={80} autoComplete="off" className="field" /></label>
                      <button disabled={busy} className="button button-plain">Save</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {o.stage !== 'Ended' && (
            <section>
              <h2 className="text-lg font-semibold">Units</h2>
              <ul className="mt-1">
                {units.map((u) => (
                  <li key={u.id} className="flex min-h-12 items-center justify-between gap-3">
                    <span>{u.name}</span>
                    <span className="flex items-center gap-3"><span className="text-quiet tabular-nums">{u.incident ?? 'Free'}</span>
                      {may && <button disabled={busy} onClick={() => save(() => operationUnitAction(id, o.version, u.id, false))} aria-label={`Take out ${u.name}`} className="button button-plain">Take out</button>}
                    </span>
                  </li>
                ))}
              </ul>
              {units.length === 0 && !joinable.length && <p className="text-quiet">{agreed.length ? 'No unit is free to join.' : 'Units can join once their agency agrees.'}</p>}
              {may && joinable.length > 0 && <Add label="Unit" busy={busy} button="Add unit" options={joinable.map((u) => [u.id, `${u.name}, ${u.agency}`])} add={(key) => save(() => operationUnitAction(id, o.version, key, true))} />}
            </section>
          )}
          <section>
            <h2 className="text-lg font-semibold">History</h2>
            {history.length === 0 && <p className="text-quiet">No steps yet.</p>}
            <ol className="mt-1">
              {history.slice(0, all ? undefined : FIRST).map((l) => (
                <li key={l.id} className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3 py-1"><time dateTime={l.at} className="text-quiet tabular-nums">{when(l.at)}</time><span className="wrap-anywhere">{l.name} {logText(l)}</span></li>
              ))}
            </ol>
            {!all && history.length > FIRST && <button onClick={() => setAll(true)} className="button button-plain mt-2">Show more</button>}
          </section>
        </div>
      </div>
    </main>
  )
}

function Add({ label, options, button, busy, add }: { label: string; options: [string, string][]; button: string; busy: boolean; add: (key: string) => void }) {
  return (
    <form className="mt-2 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); add(String(new FormData(e.currentTarget).get('key'))) }}>
      <select name="key" aria-label={label} className="field w-auto min-w-0 max-w-full grow">{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select>
      <button disabled={busy} className="button button-plain">{button}</button>
    </form>
  )
}
