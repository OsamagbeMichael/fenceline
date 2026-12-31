'use client'

import { useCallback, useRef, useState } from 'react'

/** Runs one save at a time. The ref stops the second click of a double click, which comes before the button has greyed out. */
export function useAct() {
  const working = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const act = useCallback(async (work: () => Promise<unknown>) => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch {
      setError('That didn’t save. Try again.')
    } finally {
      working.current = false
      setBusy(false)
    }
  }, [])
  return { act, busy, error }
}
