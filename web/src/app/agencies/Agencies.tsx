'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useDisplay } from '@/lib/display'
import type { Operation } from '@/lib/operations'
import { clock } from '@/lib/time'
import type { Agency, Kind, Unit } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { AGENCIES, KIND_TEXT } from '@/lib/workflow'
import { agreeSupportAction, askSupportAction, sendMessageAction } from '../actions'

type Data = {
  units: Unit[]
  incidents: { id: number; reference: string; kind: Kind }[]
  requests: { id: number; agency: Agency; status: 'asked' | 'agreed'; createdAt: string; reference: string | null }[]
  operations: Operation[]
  messages: { id: number; agency: Agency; body: string; createdAt: string; name: string }[]
}

export function Agencies({ mayAsk, mayPlan }: { mayAsk: boolean; mayPlan: boolean }) {
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Data | null>('/api/agencies', null, lowData ? 12_000 : 3000)
  const [allRequests, setAllRequests] = useState(false)
  const [allOperations, setAllOperations] = useState(false)

  const { act: run, busy, error } = useAct()
  const act = (work: () => Promise<unknown>) => run(async () => { await work(); await refresh() })
  if (!data) return <main className="px-4 sm:px-6" aria-busy="true">{lost ? <p role="alert" className="text-alarm">Can’t load agencies. Trying again.</p> : <div className="h-96 rounded-md bg-panel" />}</main>

  return (
    <main className="px-4 pb-8 sm:px-6">
      <h1 className="text-2xl font-semibold">{data.units.filter((u) => !u.incident).length} of {data.units.length} units are free</h1>
      {lost && <p role="alert" className="mt-2 text-alarm">Connection lost. This may be out of date.</p>}
      {error && <p role="alert" className="mt-2 text-alarm">{error}</p>}
      <div className="mt-4 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {AGENCIES.map((agency) => (
          <section key={agency}>
            <h2 className="text-lg font-semibold">{agency}</h2>
            <ul className="mt-1">
              {data.units.filter((u) => u.agency === agency).map((u) => (
                <li key={u.id} className="flex justify-between gap-3 py-1"><span>{u.name}</span><span className={u.incident ? 'font-semibold tabular-nums' : 'text-quiet'}>{u.incident ?? 'Free'}</span></li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid content-start gap-8">
          <section>
            <h2 className="text-lg font-semibold">Support</h2>
            {mayAsk && (
              <form
                className="mt-2 flex flex-wrap gap-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  act(() => askSupportAction(String(form.get('agency')), Number(form.get('incident')) || null))
                }}
              >
                <select name="agency" aria-label="Agency" className="field w-auto">{AGENCIES.map((a) => <option key={a}>{a}</option>)}</select>
                <select name="incident" aria-label="Incident" className="field w-auto max-w-full">
                  <option value="">No incident</option>
                  {data.incidents.map((i) => <option key={i.id} value={i.id}>{i.reference}, {KIND_TEXT[i.kind]}</option>)}
                </select>
                <button disabled={busy} className="button button-main">Ask for support</button>
              </form>
            )}
            {data.requests.length === 0 && <p className="mt-2 text-quiet">No requests yet.</p>}
            <ul className="mt-2">
              {data.requests.slice(0, allRequests ? undefined : 4).map((r) => (
                <li key={r.id} className="flex min-h-12 items-center justify-between gap-3">
                  <span>{r.agency}{r.reference && `, ${r.reference}`} <span className="text-quiet tabular-nums">{clock(r.createdAt).slice(0, 5)}</span></span>
                  {r.status === 'agreed' ? <span className="text-quiet">Agreed</span>
                    : mayAsk ? <button disabled={busy} onClick={() => act(() => agreeSupportAction(r.id))} className="button button-plain">They agreed</button>
                    : <span className="font-semibold">Waiting</span>}
                </li>
              ))}
            </ul>
            {!allRequests && data.requests.length > 4 && <button onClick={() => setAllRequests(true)} className="button button-plain">Show more</button>}
          </section>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Joint operations</h2>
              {mayPlan && <Link href="/operations/new" className="button button-plain">Plan an operation</Link>}
            </div>
            <ul className="-mx-3 mt-1">
              {data.operations.slice(0, allOperations ? undefined : 5).map((o) => {
                const waiting = o.stage === 'Ended' ? [] : o.agencies.filter((a) => !a.agreedBy)
                return (
                  <li key={o.id}>
                    <Link href={`/operations/${o.id}`} className="block rounded-md px-3 py-2 hover:bg-raised">
                      <span className="flex justify-between gap-3"><span className="font-semibold underline decoration-line underline-offset-4 wrap-anywhere">{o.name}</span><span>{o.stage}</span></span>
                      <span className="text-quiet wrap-anywhere">{o.area}. {waiting.length ? `Waiting for ${waiting.map((a) => a.agency).join(', ')}.` : `${o.agencies.map((a) => a.agency).join(', ')}.`}</span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            {data.operations.length === 0 && <p className="text-quiet">None yet.</p>}
            {!allOperations && data.operations.length > 5 && <button onClick={() => setAllOperations(true)} className="button button-plain">Show more</button>}
          </section>
        </div>
        <section className="flex flex-col">
          <h2 className="text-lg font-semibold">Shared messages</h2>
          <ol className="mt-2 flex max-h-96 min-h-40 flex-col-reverse gap-3 overflow-y-auto rounded-md bg-panel p-4" aria-live="polite">
            {data.messages.toReversed().map((m) => (
              <li key={m.id}><p className="text-quiet">{m.name} to {m.agency}, <time dateTime={m.createdAt} className="tabular-nums">{clock(m.createdAt).slice(0, 5)}</time></p><p className="wrap-anywhere">{m.body}</p></li>
            ))}
            {data.messages.length === 0 && <li className="m-auto text-quiet">No messages yet.</li>}
          </ol>
          {mayAsk && (
            <form
              className="mt-3 flex flex-wrap gap-3"
              onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const fields = new FormData(form)
                act(async () => {
                  await sendMessageAction(String(fields.get('to')), String(fields.get('body')))
                  form.reset()
                })
              }}
            >
              <select name="to" aria-label="To" className="field w-auto">{AGENCIES.map((a) => <option key={a}>{a}</option>)}</select>
              <input name="body" aria-label="Message" required maxLength={500} autoComplete="off" className="field w-auto min-w-0 grow" />
              <button disabled={busy} className="button button-plain">Send message</button>
            </form>
          )}
        </section>
      </div>
    </main>
  )
}
