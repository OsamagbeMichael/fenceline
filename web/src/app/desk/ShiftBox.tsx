'use client'

import { useState } from 'react'
import type { Shift } from '@/lib/cover'
import type { Patrol } from '@/lib/guard'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { breakAction, endShiftAction, startShiftAction } from '../actions'

const HOURS = [8, 10, 12]
const BREAKS = [10, 20, 30]
const clock = (at: string | number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })
export type ShiftState = { shift: Shift | null; patrol: Patrol | null }

/** On shift, alarms sound here. If nobody answers, the server calls the commander. */
export function ShiftBox({ first, posts }: { first: ShiftState; posts: { id: number; name: string }[] }) {
  const { data: { shift, patrol }, refresh } = usePoll<ShiftState>('/api/shift', first, 5000)
  const { act, busy, error } = useAct()
  const [hours, setHours] = useState(8)
  const [post, setPost] = useState<number | null>(posts[0]?.id ?? null)
  const run = (work: () => Promise<unknown>) => act(async () => { await work(); await refresh() })
  return (
    <section aria-label="Shift">
      {shift ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="font-semibold">{shift.breakEnds ? `On a break until ${clock(shift.breakEnds)}` : `On shift until ${clock(shift.endsAt)}`}</p>
            <button disabled={busy} onClick={() => { if (confirm('End your shift? Alarms will stop sounding here.')) run(endShiftAction) }} className="button button-plain">End shift</button>
          </div>
          {shift.breakEnds ? (
            <button disabled={busy} onClick={() => run(() => breakAction(null))} className="button button-plain mt-3 w-full">I’m back</button>
          ) : (
            <select aria-label="Take a break" title="Nobody checks if you’re awake during a break. Camera alarms still sound." value="" disabled={busy} onChange={(e) => run(() => breakAction(Number(e.target.value)))} className="field mt-3 w-full">
              <option value="" disabled>Take a break</option>
              {BREAKS.map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </select>
          )}
          {patrol && (
            <div className="mt-4">
              <p className="font-semibold">Patrol by {clock(patrol.due)}</p>
              <ul className="mt-1">
                {patrol.stops.map((s, i) => <li key={i} className="flex justify-between gap-3"><span>{s.name}</span><span className={s.done ? '' : 'text-quiet'}>{s.done ? 'Seen' : 'Not yet'}</span></li>)}
              </ul>
            </div>
          )}
        </>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {posts.length > 0 && (
            <select aria-label="Your post" value={post ?? ''} onChange={(e) => setPost(Number(e.target.value) || null)} className="field col-span-2">
              {posts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              <option value="">No post on camera</option>
            </select>
          )}
          <select aria-label="Shift length" value={hours} onChange={(e) => setHours(Number(e.target.value))} className="field">
            {HOURS.map((h) => <option key={h} value={h}>{h} hours</option>)}
          </select>
          <button disabled={busy} onClick={() => run(() => startShiftAction(hours, post))} title="Alarms sound here. If you don’t answer, the commander is called." className="button button-plain">Start shift</button>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-alarm">{error}</p>}
    </section>
  )
}
