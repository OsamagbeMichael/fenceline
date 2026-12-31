'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Box } from '@/lib/types'

export type Seen = { id: number; label: string; box: Box; inZone: boolean }
export type Link = 'connecting' | 'ready' | 'offline'

/**
 * Sends the 3D camera's or drone's pictures to the same AI that watches the real cameras.
 * One picture at a time: the next goes out only when the last has an answer, so a slow computer just looks less often.
 */
export function useLookout(onSeen: (picture: HTMLCanvasElement, seen: Seen[]) => void, to: 'exercise' | 'drone' = 'exercise', flight?: number) {
  const [link, setLink] = useState<Link>('connecting')
  const [saving, setSaving] = useState(true)
  const socket = useRef<WebSocket | null>(null)
  const inFlight = useRef<HTMLCanvasElement | null>(null)
  const callback = useRef(onSeen)
  useEffect(() => { callback.current = onSeen }, [onSeen])

  useEffect(() => {
    let stopped = false
    let retry: ReturnType<typeof setTimeout>
    async function connect() {
      try {
        const response = await fetch('/api/stream-pass')
        if (!response.ok) throw new Error()
        const { url, pass } = await response.json()
        if (stopped) return
        const ws = new WebSocket(new URL(`/${to}`, url))
        socket.current = ws
        ws.onopen = () => {
          ws.send(JSON.stringify({ pass, flight }))
          setLink('ready')
        }
        ws.onclose = again
        ws.onmessage = ({ data }) => {
          const answer = JSON.parse(data) as { boxes: Seen[]; saving: boolean }
          setSaving(answer.saving)
          if (inFlight.current) callback.current(inFlight.current, answer.boxes)
          inFlight.current = null
        }
      } catch {
        again()
      }
    }
    function again() {
      if (stopped) return
      inFlight.current = null
      setLink('offline')
      retry = setTimeout(connect, 2000)
    }
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      socket.current?.close()
    }
  }, [to, flight])

  const isFree = useCallback(() => socket.current?.readyState === WebSocket.OPEN && !inFlight.current, [])
  const look = useCallback((picture: HTMLCanvasElement) => {
    inFlight.current = picture
    picture.toBlob((blob) => {
      if (blob && socket.current?.readyState === WebSocket.OPEN) socket.current.send(blob)
      else inFlight.current = null
    }, 'image/jpeg', 0.85)
  }, [])
  /** Starts a new watch, so the AI treats the next person as someone new. */
  const restart = useCallback(() => socket.current?.close(), [])
  return { link, saving, isFree, look, restart }
}
