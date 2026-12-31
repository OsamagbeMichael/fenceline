'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { placeText } from '@/lib/describe'
import { speak, useDisplay } from '@/lib/display'
import type { Watched } from '@/lib/watches'
import { usePoll } from '@/lib/use-poll'
import { KIND_TEXT } from '@/lib/workflow'

/** Sits on the Watches link on every page, so a new incident reaches you wherever you are. */
export function WatchCount() {
  const router = useRouter()
  const { voice, lowData } = useDisplay()
  const { data } = usePoll<{ watches: Watched[] } | null>('/api/watches', null, lowData ? 30_000 : 10_000)
  const fresh = data?.watches.filter((w) => w.fresh > 0) ?? []
  const count = fresh.reduce((sum, w) => sum + w.fresh, 0)
  // The newest incident in any watch. When it goes up, something new has happened.
  const newest = data ? Math.max(0, ...fresh.flatMap((w) => w.open.map((i) => i.id))) : null
  const known = useRef<number | null>(null)

  useEffect(() => {
    if (newest === null) return
    if (known.current !== null && newest > known.current) {
      const watch = data!.watches.find((w) => w.open.some((i) => i.id === newest))!
      const i = watch.open.find((x) => x.id === newest)!
      const text = `${KIND_TEXT[i.kind]}, ${placeText(i)}`
      if (voice) speak(`${watch.name}. ${text}.`)
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        // The tag stops a second open tab from showing the same alert twice.
        const note = new Notification(watch.name, { body: `${text}${i.practice ? '. Practice.' : ''}`, tag: `incident-${i.id}` })
        note.onclick = () => { window.focus(); router.push(`/command?incident=${i.id}`) }
      }
    }
    known.current = Math.max(known.current ?? 0, newest)
  }, [newest, data, voice, router])

  if (!count) return null
  return <span className="ml-1.5 rounded bg-alarm px-1.5 text-sm font-semibold text-white tabular-nums">{count}<span className="sr-only"> new</span></span>
}
