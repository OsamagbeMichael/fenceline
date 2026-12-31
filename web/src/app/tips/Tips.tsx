'use client'

import { useState } from 'react'
import { CHANNEL_TEXT, TIP_TEXT } from '@/lib/describe'
import { useDisplay } from '@/lib/display'
import { dayAndClock } from '@/lib/time'
import type { Tip } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { joinTipAction, reviewTipAction } from '../actions'
import { PracticePhone } from './PracticePhone'

const FIRST = 6
const STRONG = 'bg-ink text-ground enabled:hover:opacity-85'

export function Tips({ states }: { states: { code: string; name: string }[] }) {
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Tip[] | null>('/api/tips', null, lowData ? 12_000 : 4000)
  const [all, setAll] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const { act, busy, error } = useAct()
  const open = data?.filter((t) => t.status === 'new' || t.status === 'verified') ?? []
  const done = data?.filter((t) => t.status === 'promoted' || t.status === 'dismissed') ?? []

  const review = (tip: Tip, to: 'verified' | 'promoted' | 'dismissed') => act(async () => {
    setMessage(null)
    const result = await reviewTipAction(tip.id, to)
    setMessage(result === null ? 'Someone else already handled that report.' : to === 'promoted' ? `${result} opened.` : null)
    await refresh()
  })

  const join = (tip: Tip) => act(async () => {
    const result = await joinTipAction(tip.id, tip.match!.id)
    setMessage(result ? `Added to ${result}.` : 'That incident has closed, or someone else handled the report.')
    await refresh()
  })

  return (
    <main className="grid gap-8 px-4 pb-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <section aria-labelledby="queue">
        <h1 id="queue" className="text-2xl font-semibold">Public reports</h1>
        <p className="text-quiet">Most urgent first. Open a score to see why.</p>
        {lost && <p role="alert" className="mt-2 text-alarm">Connection lost. This list may be out of date.</p>}
        {error && <p role="alert" className="mt-3 text-alarm">{error}</p>}
        {message && <p role="status" className="mt-3 rounded-md bg-raised px-3 py-2">{message}</p>}
        {!data && <div className="mt-4 h-80 rounded-md bg-panel" aria-busy="true" />}
        {data && open.length === 0 && <p className="mt-4 text-quiet">No reports are waiting.</p>}
        <ul className="mt-4 grid gap-3">
          {open.slice(0, all ? undefined : FIRST).map((t) => (
            <li key={t.id} className="grid gap-x-5 gap-y-3 rounded-md bg-panel p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <details className="relative">
                <summary className="cursor-pointer text-2xl font-semibold tabular-nums" aria-label={`Score ${t.score} of 100. Show why`}>{t.score}</summary>
                <ul className="absolute z-10 mt-1 w-72 rounded-md bg-raised p-3 shadow-lg">{t.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </details>
              <div>
                <h2 className="font-semibold">{TIP_TEXT[t.kind]}{t.status === 'verified' && <span className="font-normal text-quiet">, verified</span>}</h2>
                <p className="text-lg wrap-anywhere">{t.body}</p>
                <p className="text-quiet">{[t.lga, states.find((s) => s.code === t.state)?.name].filter(Boolean).join(', ')}, by {CHANNEL_TEXT[t.channel]}, {dayAndClock(t.createdAt)}{t.lat !== null && '. Sent their position.'}</p>
              </div>
              <div className="flex flex-wrap content-start gap-2">
                <button disabled={busy} onClick={() => review(t, 'dismissed')} className="button button-plain">Dismiss</button>
                {t.status === 'new' && <button disabled={busy} onClick={() => review(t, 'verified')} className="button button-plain">Mark verified</button>}
                <button disabled={busy} onClick={() => review(t, 'promoted')} className={`button ${t.match ? 'button-plain' : STRONG}`}>Open incident</button>
                {t.match && <button disabled={busy} onClick={() => join(t)} className={`button ${STRONG}`} title="Same area, same day and a type that fits">Add to {t.match.reference}</button>}
              </div>
            </li>
          ))}
        </ul>
        {!all && open.length > FIRST && <button onClick={() => setAll(true)} className="button button-plain mt-3">Show more</button>}
        {done.length > 0 && (
          <details className="mt-6">
            <summary className="cursor-pointer py-2 font-semibold">Handled reports</summary>
            <ul>
              {done.map((t) => <li key={t.id} className="flex justify-between gap-4 py-1.5"><span className="truncate">{t.body}</span><span className="shrink-0 text-quiet">{t.incident ?? 'Dismissed'}</span></li>)}
            </ul>
          </details>
        )}
      </section>
      <PracticePhone refresh={refresh} />
    </main>
  )
}
