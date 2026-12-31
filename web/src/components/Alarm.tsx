'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { answerAlarmAction, confirmAlertAction, demoSignIn, dismissAlertAction, sendDroneToAlarmAction } from '@/app/actions'
import type { Ring } from '@/lib/cover'
import { LOUDER } from '@/lib/cover-rules'
import { speak } from '@/lib/display'
import { allowSound, siren } from '@/lib/siren'
import { useAct } from '@/lib/use-act'
import { usePoll } from '@/lib/use-poll'
import { Picture } from './Picture'

function words(r: Ring): { title: string; text?: string; button?: string } {
  const guard = r.guard ?? 'The guard'
  if (r.kind === 'alert') return { title: `${r.label![0].toUpperCase()}${r.label!.slice(1)} in the zone, ${r.camera}`, text: r.called ? 'No guard has answered.' : undefined }
  if (r.kind === 'camera') return { title: `${r.camera} camera is down`, text: r.called ? 'No guard has answered. It may be cut, covered or without power.' : 'It may be cut, covered or without power.', button: 'I’m checking it' }
  if (r.kind === 'nobody') return { title: 'Nobody is on shift', text: 'The night has started and no guard has signed on.', button: 'I’m dealing with it' }
  if (r.kind === 'patrol') return { title: 'The patrol wasn’t finished', text: r.problem ?? undefined, button: r.called ? 'I’m dealing with it' : 'I’m going now' }
  if (r.kind === 'still') return r.called
    ? { title: `${guard} isn’t moving`, text: `At ${r.place}. They didn’t answer.`, button: 'I’ll check on them' }
    : { title: 'Are you awake?', text: `You haven’t moved at ${r.place}.`, button: 'I’m awake' }
  if (r.kind === 'away') return r.called
    ? { title: `${guard} has left ${r.place}`, text: 'They didn’t answer.', button: 'I’ll check on them' }
    : { title: 'Are you there?', text: `The camera can’t see you at ${r.place}.`, button: 'I’m awake' }
  return r.called ? { title: `${guard} missed an awake check`, button: 'I’ll check on them' } : { title: 'Are you awake?', button: 'I’m awake' }
}

/** Rings on every page for the guard on shift, and for whoever has been called because the guard didn't answer. */
export function Alarm({ practice }: { practice: boolean }) {
  const { data, refresh } = usePoll<{ rings: Ring[]; commanderAfter: number } | null>('/api/cover', null, 3000)
  const { act, busy, error } = useAct()
  const [blocked, setBlocked] = useState(false)
  const [problem, setProblem] = useState<{ id: number; text: string } | null>(null)
  const router = useRouter()
  const told = useRef(new Set<number>())
  const ring = data?.rings[0]
  const loud = !!ring && (ring.called || ring.age >= LOUDER)
  const ringing = !!ring

  useEffect(() => {
    if (!ringing) return
    let stop: (() => void) | undefined
    let over = false
    const start = async () => {
      const allowed = await allowSound()
      if (over || stop) return
      setBlocked(!allowed)
      if (allowed) stop = siren(loud)
    }
    start()
    addEventListener('pointerdown', start) // any touch lets the sound begin
    return () => { over = true; stop?.(); removeEventListener('pointerdown', start) }
  }, [ringing, loud])

  // Say the guard's name out loud, again and again. A name wakes people better than a noise.
  const call = ring && !ring.called && ring.guard ? `${ring.guard}. ${ring.place ? `${ring.place}. ` : ''}Please respond.` : null
  useEffect(() => {
    if (!call) return
    speak(call)
    const timer = setInterval(() => speak(call), 7000)
    return () => { clearInterval(timer); speechSynthesis?.cancel() }
  }, [call])

  useEffect(() => {
    if (!ring || told.current.has(ring.id)) return
    told.current.add(ring.id)
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const note = new Notification(words(ring).title, { tag: `alarm-${ring.id}`, requireInteraction: true })
      note.onclick = () => window.focus()
    }
  }, [ring])

  if (!ring) return null
  const { title, text, button } = words(ring)
  const others = data.rings.length - 1
  const left = data.commanderAfter - ring.age
  const done = (work: () => Promise<unknown>) => act(async () => { await work(); await refresh() })
  return (
    <div role="alertdialog" aria-label={title} className="fixed inset-x-3 bottom-3 z-50 rounded-md border-4 border-alarm bg-panel p-4 text-ink shadow-2xl sm:right-auto sm:left-6 sm:bottom-6 sm:w-108">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {text && <p className="mt-1">{text}</p>}
      {!ring.called && <p className="mt-1 tabular-nums">{left > 0 ? `The commander is called in ${left} seconds.` : 'The commander has been called.'}</p>}
      {ring.kind === 'alert' && <div className="mt-3"><Picture src={`/api/snapshot/${ring.alertId}`} alt={`Picture taken when a ${ring.label} entered the zone`} box={ring.box!} zone={ring.zone!} /></div>}
      {ring.called && ring.pictured && (
        // eslint-disable-next-line @next/next/no-img-element -- a private picture must skip the image cache
        <img src={`/api/cover/picture/${ring.id}`} alt={`${ring.place} when the alarm started`} className="mt-3 aspect-video w-full rounded-md object-cover" />
      )}
      {(error ?? (problem?.id === ring.id && problem.text)) && <p role="alert" className="mt-2 text-alarm">{error ?? problem?.text}</p>}
      <div className="mt-4 flex gap-3">
        {ring.kind === 'alert' ? (
          <>
            <button disabled={busy} onClick={() => done(() => confirmAlertAction(ring.alertId!))} className="button button-main min-h-14 grow text-lg">Send incident</button>
            <button disabled={busy} onClick={() => done(() => dismissAlertAction(ring.alertId!))} className="button button-plain min-h-14 grow text-lg">Dismiss alert</button>
          </>
        ) : (
          <button disabled={busy} onClick={() => done(() => answerAlarmAction(ring.id))} className={`button button-main grow text-lg ${['awake', 'still', 'away'].includes(ring.kind) && !ring.called ? 'min-h-24 text-2xl' : 'min-h-14'}`}>{button}</button>
        )}
      </div>
      {ring.called && ring.flyable && (
        <button
          disabled={busy} className="button button-plain mt-3 min-h-14 w-full text-lg"
          onClick={() => done(async () => {
            const sent = await sendDroneToAlarmAction(ring.id)
            if ('flight' in sent) router.push(`/drones?flight=${sent.flight}`)
            else setProblem({ id: ring.id, text: sent.problem })
          })}
        >
          Send a drone to look
        </button>
      )}
      {practice && !ring.called && left <= 0 && (
        <form action={demoSignIn} className="mt-3">
          <input type="hidden" name="go" value="cover" />
          <button name="role" value="commander" className="button button-plain w-full">See what the commander sees</button>
        </form>
      )}
      {blocked && <p className="mt-3 font-semibold">Your browser is blocking the sound. Tap anywhere to turn it on.</p>}
      {others > 0 && <p className="mt-3 text-quiet">{others} more waiting</p>}
    </div>
  )
}
