'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Picture } from '@/components/Picture'
import type { Alert } from '@/lib/types'
import { speak, useDisplay } from '@/lib/display'
import { clock } from '@/lib/time'
import { STATUS_TEXT } from '@/lib/workflow'
import { confirmAlertAction, dismissAlertAction } from '../actions'
import type { DeskData } from './Desk'

const ROWS = 3
const title = (alert: Alert) => `${alert.label[0].toUpperCase()}${alert.label.slice(1)} in the zone`

type Props = {
  data: DeskData | null
  lost: boolean
  refresh: () => Promise<void>
}

export function Queue({ data, lost, refresh }: Props) {
  const [picked, setPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const working = useRef(false) // stops a double click, which arrives before the button turns grey
  const [message, setMessage] = useState<string | null>(null)
  // Alerts already waiting when the page opened don't fly in. Only new ones do.
  const [firstNew, setFirstNew] = useState<number | null>(null)
  if (data && firstNew === null) setFirstNew(Math.max(0, ...data.alerts.map((a) => a.id)) + 1)

  const { voice } = useDisplay()
  const spoken = useRef(0)
  const newest = data?.alerts.at(-1)
  useEffect(() => {
    if (!newest || firstNew === null || newest.id < firstNew || newest.id <= spoken.current) return
    spoken.current = newest.id
    if (voice) speak(`${title(newest)}, ${newest.camera}.`)
  }, [newest, firstNew, voice])

  if (!data) {
    return (
      <section aria-label="Alerts" aria-busy="true">
        {lost ? <p role="alert" className="text-alarm">Can’t load alerts. Trying again.</p> : <div className="h-80 rounded-md bg-panel" />}
      </section>
    )
  }

  const current = data.alerts.find((a) => a.id === picked) ?? data.alerts[0]
  const others = data.alerts.filter((a) => a !== current).slice(0, ROWS)
  const hidden = data.total - others.length - 1

  async function review(alert: Alert, confirm: boolean) {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      if (confirm) {
        const sent = await confirmAlertAction(alert.id)
        setMessage(sent ? `${sent.reference} sent to the commander.` : 'Someone already reviewed that alert.')
      } else {
        setMessage((await dismissAlertAction(alert.id)) ? 'Alert dismissed.' : 'Someone already reviewed that alert.')
      }
      await refresh()
    } catch {
      setMessage('That didn’t save. Try again.')
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return (
    <section aria-label="Alerts" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">
        {data.total === 0 ? 'No alerts to check' : data.total === 1 ? '1 alert to check' : `${data.total} alerts to check`}
      </h2>
      {lost && <p role="alert" className="text-alarm">Connection lost. This list may be out of date.</p>}

      {current && (
        <FlyIn key={current.id} alert={current} active={current.id >= (firstNew ?? 0) && picked !== current.id}>
          <article className="rounded-md bg-panel p-3">
            <Picture src={`/api/snapshot/${current.id}`} alt={`Picture taken when a ${current.label} entered the zone`} box={current.box} zone={current.zone} />
            <div className="mt-2 flex justify-between gap-3">
              <h3 className="font-semibold">{title(current)}<span className="block font-normal text-quiet">{current.camera}</span></h3>
              <time dateTime={current.createdAt} className="text-quiet tabular-nums">{clock(current.createdAt)}</time>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button disabled={busy} onClick={() => review(current, false)} className="button button-plain">Dismiss alert</button>
              <button disabled={busy} onClick={() => review(current, true)} className="button button-main">Send incident</button>
            </div>
          </article>
        </FlyIn>
      )}

      {others.map((alert) => (
        <FlyIn key={alert.id} alert={alert} active={alert.id >= (firstNew ?? 0)}>
          <button onClick={() => setPicked(alert.id)} className="flex w-full cursor-pointer items-center gap-3 rounded-md bg-panel p-2 text-left hover:bg-raised">
            <span className="w-24 shrink-0"><Picture src={`/api/snapshot/${alert.id}`} alt="" box={alert.box} zone={alert.zone} /></span>
            <span className="grow">{title(alert)}<span className="block text-quiet">{alert.camera}</span></span>
            <time dateTime={alert.createdAt} className="text-quiet tabular-nums">{clock(alert.createdAt)}</time>
          </button>
        </FlyIn>
      ))}
      {hidden > 0 && <p className="text-quiet">{hidden} more waiting</p>}

      <p role="status" className="min-h-6">{message}</p>

      {data.incidents.length > 0 && (
        <div>
          <h2 className="text-lg font-semibold">Sent to the commander</h2>
          <ul className="mt-1">
            {data.incidents.map((incident) => (
              <li key={incident.id} className="flex justify-between py-1.5">
                <span className="tabular-nums">{incident.reference}</span>
                <span className="text-quiet">{STATUS_TEXT[incident.status]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** A new alert travels from the person on the video into the queue, so the eye knows where it came from. */
function FlyIn({ alert, active, children }: {
  alert: Alert
  active: boolean
  children: React.ReactNode
}) {
  const card = useRef<HTMLDivElement>(null)
  const shouldFly = useRef(active)
  useLayoutEffect(() => {
    const video = document.querySelector(`[data-camera="${CSS.escape(alert.cameraId)}"]`)?.getBoundingClientRect()
    const own = card.current?.getBoundingClientRect()
    if (!shouldFly.current || !video || !own || flown.has(alert.id)) return
    flown.add(alert.id)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const [x1, y1, x2, y2] = alert.box
    const x = video.left + ((x1 + x2) / 2) * video.width - (own.left + own.width / 2)
    const y = video.top + ((y1 + y2) / 2) * video.height - (own.top + own.height / 2)
    const scale = Math.max(0.15, ((x2 - x1) * video.width) / own.width)
    card.current!.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.2 },
        { opacity: 1, offset: 0.35 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [alert])
  // Once an alert has been on screen it never flies again, even if it moves to the top of the queue.
  useEffect(() => void flown.add(alert.id), [alert.id])
  return <div ref={card} className="relative z-20">{children}</div>
}
const flown = new Set<number>()
