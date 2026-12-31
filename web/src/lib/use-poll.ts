'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** Asks the server for fresh data every few seconds. `lost` is true while it can't be reached. */
export function usePoll<T>(url: string, initial: T, everyMs: number) {
  const [data, setData] = useState(initial)
  const [lost, setLost] = useState(false)
  const newest = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++newest.current
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
      if (response.status === 401) return window.location.reload() // signed out: the server sends us to the sign-in page
      if (!response.ok) throw new Error()
      const fresh = await response.json()
      if (mine !== newest.current) return // a later request has already started
      setData(fresh)
      setLost(false)
    } catch {
      if (mine === newest.current) setLost(true)
    }
  }, [url])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const loop = async () => {
      await refresh()
      if (!stopped) timer = setTimeout(loop, everyMs)
    }
    timer = setTimeout(loop, 0)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [refresh, everyMs])

  return { data, lost, refresh }
}
