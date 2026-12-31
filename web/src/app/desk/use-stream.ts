'use client'

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import type { Box } from '@/lib/types'

type Header = {
  boxes: { id: number; label: string; box: Box; inZone: boolean }[]
  ended: boolean
  saving: boolean
}
export type StreamState = 'connecting' | 'playing' | 'ended' | 'offline'

/** Opens the camera stream and paints every picture, with its boxes, onto the canvas. */
export function useStream(canvas: RefObject<HTMLCanvasElement | null>, camera: string, on: boolean) {
  const [state, setState] = useState<StreamState>('connecting')
  const [saving, setSaving] = useState(true)
  const socket = useRef<WebSocket | null>(null)

  useEffect(() => {
    if (!on) return
    let stopped = false
    let retry: ReturnType<typeof setTimeout>

    async function connect() {
      try {
        const response = await fetch('/api/stream-pass')
        if (!response.ok) throw new Error()
        const { url, pass } = await response.json()
        if (stopped) return
        const ws = new WebSocket(url)
        socket.current = ws
        ws.binaryType = 'arraybuffer'
        ws.onopen = () => ws.send(JSON.stringify({ pass, camera }))
        ws.onclose = again
        let busy = false
        ws.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
          const size = new DataView(data).getUint32(0)
          const header: Header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)))
          setState(header.ended ? 'ended' : 'playing')
          setSaving(header.saving)
          if (busy) return // still painting the last one: skip this picture rather than queue it
          busy = true
          try {
            const picture = await createImageBitmap(new Blob([new Uint8Array(data, 4 + size)]))
            if (canvas.current && !stopped) paint(canvas.current, picture, header)
            picture.close()
          } finally {
            busy = false
          }
        }
      } catch {
        again()
      }
    }

    function again() {
      if (stopped) return
      setState('offline')
      retry = setTimeout(connect, 2000)
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      socket.current?.close()
    }
  }, [canvas, camera, on])

  const replay = useCallback(() => socket.current?.send('replay'), [])
  return { state, saving, replay }
}

function paint(canvas: HTMLCanvasElement, picture: ImageBitmap, { boxes }: Header) {
  if (canvas.width !== picture.width) {
    canvas.width = picture.width
    canvas.height = picture.height
  }
  const pen = canvas.getContext('2d')!
  const { width: w, height: h } = canvas
  pen.drawImage(picture, 0, 0)
  pen.font = '600 17px Barlow, sans-serif'
  pen.lineWidth = 3
  for (const { box, label, inZone } of boxes) {
    const [x, y, right, bottom] = [box[0] * w, box[1] * h, box[2] * w, box[3] * h]
    const colour = inZone ? '#ff5236' : '#ffffff'
    pen.strokeStyle = colour
    pen.strokeRect(x, y, right - x, bottom - y)
    const text = label[0].toUpperCase() + label.slice(1)
    const top = Math.max(0, y - 25)
    pen.fillStyle = colour
    pen.fillRect(x - 1.5, top, pen.measureText(text).width + 14, 25)
    pen.fillStyle = '#161715'
    pen.fillText(text, x + 5.5, top + 18)
  }
}
