'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Picture } from '@/components/Picture'
import { confidence, LEVEL_TEXT } from '@/lib/confidence'
import { CHANNEL_TEXT, GUESSED_TEXT, incidentTitle, logText, placeText } from '@/lib/describe'
import { km, nearest } from '@/lib/geo'
import { can } from '@/lib/permissions'
import { dayAndClock, clock } from '@/lib/time'
import type { Incident, JoinedTip, LogEntry, Role, Unit } from '@/lib/types'
import { useAct } from '@/lib/use-act'
import { NEXT, OUTCOMES } from '@/lib/workflow'
import { moveIncidentAction } from '../actions'
import { SiteMap } from './SiteMap'

type Props = { incident: Incident; log: LogEntry[]; tips: JoinedTip[]; units: Unit[]; role: Role; refresh: () => Promise<void> }

export function Detail({ incident, log, tips, units, role, refresh }: Props) {
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number] | ''>('')
  const [picked, setPicked] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const { act, busy, error } = useAct()

  const sure = confidence(incident)
  const next = NEXT[incident.status]
  const allowed = next && can(role, next.needs)
  const at = incident.lat !== null ? { lat: incident.lat, lng: incident.lng! } : null
  const distance = (u: Unit) => (at ? km(u, at) : 0)
  const free = units.filter((u) => !u.incident && u.kind !== 'drone').sort((a, b) => distance(a) - distance(b))
  // The computer suggests the nearest free patrol. The commander can choose any other.
  const unitId = picked ?? (at ? nearest(free.filter((u) => u.kind === 'patrol'), at)?.id : undefined) ?? free[0]?.id ?? ''
  const ready = next?.to === 'closed' ? outcome !== '' : next?.to === 'dispatched' ? unitId !== '' : true

  const move = () => act(async () => {
    if (!next) return
    const { id } = incident
    const moved = await moveIncidentAction(
      next.to === 'closed' ? { id, to: 'closed', outcome: outcome || OUTCOMES[0] }
      : next.to === 'dispatched' ? { id, to: 'dispatched', unitId }
      : { id, to: next.to as 'acknowledged' | 'arrived' },
    )
    setNote(moved ? null : next.to === 'dispatched' ? 'That unit was just sent somewhere else. Choose another.' : 'Someone else updated this incident first. This is the latest.')
    await refresh()
  })

  return (
    <article>
      <Link href="/command" className="mb-2 inline-flex min-h-11 items-center underline lg:hidden">All incidents</Link>
      <div className="flex min-h-11 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{incidentTitle(incident)}</h1>
          <p className="text-quiet">
            {placeText(incident)}, {dayAndClock(incident.seenAt ?? incident.createdAt)}. <span className="tabular-nums">{incident.reference}</span>
            {incident.practice && ', practice'}
          </p>
        </div>
        {next && allowed && (
          <div className="flex flex-wrap gap-3">
            {next.to === 'dispatched' && (
              <select aria-label="Unit" value={unitId} onChange={(e) => setPicked(e.target.value)} className="field w-auto">
                {free.length === 0 && <option value="">No unit is free</option>}
                {free.map((u) => <option key={u.id} value={u.id}>{u.name}{at ? `, ${distance(u).toFixed(1)} km` : ''}</option>)}
              </select>
            )}
            {next.to === 'closed' && (
              <select aria-label="Outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className="field w-auto">
                <option value="" disabled>Choose an outcome</option>
                {OUTCOMES.map((o) => <option key={o}>{o}</option>)}
              </select>
            )}
            <button onClick={move} disabled={busy || !ready} className="button button-main">{next.button}</button>
          </div>
        )}
        {!next && <p className="font-semibold">Closed: {incident.outcome}</p>}
      </div>
      {(error ?? note) && <p role="alert" className="mt-2 text-alarm">{error ?? note}</p>}
      {incident.summary && <p className="mt-3 text-lg">{incident.summary}</p>}
      {incident.operationId && <p className="mt-1">Part of <Link href={`/operations/${incident.operationId}`} className="underline">{incident.operation}</Link></p>}
      <p className="mt-1"><strong>{LEVEL_TEXT[sure.level]}.</strong> {sure.why}</p>

      <div className={`mt-4 grid gap-6 ${incident.alertId ? 'xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]' : 'md:grid-cols-2'}`}>
        {incident.alertId && can(role, 'watch') && (
          <Picture
            src={`/api/snapshot/${incident.alertId}`} alt={`Picture taken when a ${incident.label} entered the zone`}
            box={incident.box!} zone={incident.zone!}
          />
        )}
        <div className={incident.alertId ? 'grid content-start gap-6 md:max-xl:grid-cols-2' : 'contents'}>
          {at ? (
            <div>
              <SiteMap {...at} name={placeText(incident)} />
              {incident.guessed && <p className="mt-2 font-semibold">{GUESSED_TEXT}</p>}
            </div>
          ) : (
            <p className="rounded-md bg-raised p-4">
              This camera has no position yet.{' '}
              {can(role, 'zone') && incident.cameraId && <Link className="underline" href={`/map?place=${incident.cameraId}`}>Place it on the map</Link>}
            </p>
          )}
          <div>
            <h2 className="font-semibold">History</h2>
            {log.length === 0 && <p className="mt-1 text-quiet">No steps yet.</p>}
            <ol className="mt-1">
              {log.map((entry) => (
                <li key={entry.id} className="flex gap-3 py-1">
                  <time dateTime={entry.at} className="text-quiet tabular-nums">{clock(entry.at)}</time>
                  <span>{entry.name} {logText(entry)}</span>
                </li>
              ))}
            </ol>
            {tips.length > 1 && (
              <>
                <h2 className="mt-5 font-semibold">Public reports of this</h2>
                <ul className="mt-1">
                  {tips.map((t) => (
                    <li key={t.id} className="py-1 wrap-anywhere">{t.body} <span className="text-quiet">By {CHANNEL_TEXT[t.channel]}, {dayAndClock(t.createdAt)}</span></li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
