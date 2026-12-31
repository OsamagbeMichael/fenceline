'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { feedAction, startFeedAction } from '@/app/actions'
import { useAct } from '@/lib/use-act'

/** On or off for this tab only. It stops by itself, so a forgotten tab doesn't fill the lists all night. */
const KEY = 'fenceline-feed-ends'
const MINUTES = 10
const listeners = new Set<() => void>()
const isOn = () => {
  try {
    return Number(sessionStorage.getItem(KEY)) > Date.now()
  } catch {
    return false
  }
}
function set(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, String(Date.now() + MINUTES * 60_000))
    else sessionStorage.removeItem(KEY)
  } catch { /* a private window: the feed stays off */ }
  listeners.forEach((l) => l())
}
const useFeed = () => useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), isOn, () => false)

export function StartFeed() {
  const on = useFeed()
  const { act, busy, error } = useAct()
  if (on) return null
  return (
    <>
      <button disabled={busy} onClick={() => act(async () => { await startFeedAction(); set(true) })} className="button button-plain">Start practice feed</button>
      {error && <p role="alert" className="text-alarm">{error}</p>}
    </>
  )
}

/** Lives in the header, so the feed keeps going from page to page. */
export function FeedRunner() {
  const on = useFeed()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!on) return
    const tick = async () => {
      if (!isOn()) return set(false)
      if (document.hidden) return
      try {
        await feedAction()
        setFailed(false)
      } catch {
        setFailed(true)
      }
    }
    const first = setTimeout(tick, 500)
    const timer = setInterval(tick, 7000)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [on])
  if (!on) return null
  return <button onClick={() => set(false)} title={`Stops by itself after ${MINUTES} minutes`} className="button button-plain">{failed ? 'Feed lost, stop it' : 'Stop practice feed'}</button>
}
