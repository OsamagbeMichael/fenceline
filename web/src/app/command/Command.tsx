'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import type { Next } from '@/lib/briefing'
import { placeText } from '@/lib/describe'
import { speak, useDisplay } from '@/lib/display'
import type { Incident, JoinedTip, LogEntry, Role, Unit } from '@/lib/types'
import { usePoll } from '@/lib/use-poll'
import { clock } from '@/lib/time'
import { waitingText } from '@/lib/waiting-text'
import { KIND_TEXT, STATUS_TEXT } from '@/lib/workflow'
import { Detail } from './Detail'

type Data = { incidents: Incident[]; log: LogEntry[]; tips: JoinedTip[]; units: Unit[]; briefing: { text: string; next: Next } }

export function Command({ role }: { role: Role }) {
  const chosen = Number(useSearchParams().get('incident')) || null
  const { voice, lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<Data | null>(`/api/command?id=${chosen ?? ''}`, null, lowData ? 10_000 : 2000)

  const newest = data ? Math.max(0, ...data.incidents.map((i) => i.id)) : null
  const known = useRef<number | null>(null)
  useEffect(() => {
    if (newest === null) return
    const fresh = data!.incidents.find((i) => i.id === newest)
    if (voice && known.current !== null && newest > known.current && fresh) speak(`New incident. ${KIND_TEXT[fresh.kind]}, ${placeText(fresh)}.`)
    known.current = Math.max(known.current ?? 0, newest)
  }, [newest, data, voice])

  if (!data) {
    return (
      <main className="px-4 sm:px-6" aria-busy="true">
        {lost ? <p role="alert" className="text-alarm">Can’t load incidents. Trying again.</p> : <div className="h-96 rounded-md bg-panel" />}
      </main>
    )
  }
  if (data.incidents.length === 0) {
    return (
      <main className="px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-semibold">No incidents yet</h1>
        <p className="mt-2 text-quiet">Incidents appear here when an operator confirms an alert.</p>
      </main>
    )
  }

  const incident = data.incidents.find((i) => i.id === chosen)
  const { text, next } = data.briefing
  return (
    <main className="px-4 pb-6 sm:px-6">
      {!incident && <h1 className="sr-only">Incidents</h1>}
      <div className={`mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-lg ${chosen ? 'max-lg:hidden' : ''}`}>
        <p className="font-semibold">{text}</p>
        {next && !chosen && <Link href={next.href} className="underline">{next.text}</Link>}
        <Link href="/summary" className="text-base text-quiet underline lg:ml-auto">Summary for leaders</Link>
      </div>
      {/* On a phone you see the list or one incident. On a wide screen you see both. */}
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <nav aria-label="Incidents" className={chosen ? 'max-lg:hidden' : ''}>
          {lost && <p role="alert" className="mb-2 text-alarm">Connection lost. This list may be out of date.</p>}
          <ul className="grid gap-1 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto">
            {data.incidents.map((i) => {
              const waiting = i.status === 'sent' ? waitingText(new Date(i.createdAt), new Date()) : null
              return (
                <li key={i.id}>
                  <Link
                    href={`/command?incident=${i.id}`} scroll={false}
                    aria-current={i.id === chosen ? 'page' : undefined}
                    className="block rounded-md px-3 py-2.5 hover:bg-raised aria-[current]:bg-panel"
                  >
                    <span className="flex justify-between gap-3">
                      <span className="font-semibold">{KIND_TEXT[i.kind]}</span>
                      <time dateTime={i.createdAt} className="text-quiet tabular-nums">{clock(i.createdAt).slice(0, 5)}</time>
                    </span>
                    <span className="flex justify-between gap-3 text-quiet">
                      <span className="truncate">{placeText(i)}</span>
                      <span className={`shrink-0 ${i.status === 'sent' ? 'font-semibold text-alarm' : ''}`}>{STATUS_TEXT[i.status]}</span>
                    </span>
                    {waiting && <span className="text-quiet">{waiting}</span>}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
        {incident ? (
          <Detail key={incident.id} incident={incident} log={data.log} tips={data.tips} units={data.units} role={role} refresh={refresh} />
        ) : (
          <p className={`grid min-h-96 place-items-center rounded-md bg-panel text-quiet ${chosen ? '' : 'max-lg:hidden'}`}>
            {chosen ? 'This incident isn’t in the list.' : 'Choose an incident to see it here.'}
          </p>
        )}
      </div>
    </main>
  )
}
