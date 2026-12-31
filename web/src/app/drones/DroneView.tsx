'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { where } from '@/lib/drone-rules'
import type { Flight } from '@/lib/drones'
import type { Site } from '../exercise/site'
import { type Seen, useLookout } from '../exercise/use-lookout'

const HEIGHT = 25 // metres
const AWAY = 21 // metres to the side, so it looks down at 50 degrees: the angle that did best in measure/
const ZOOMS = [1, 2, 4]

/** Choices drawn over the picture. */
function Pick<T extends string | number>({ label, value, options, onPick, className }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void; className: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={`absolute top-3 flex rounded-md bg-black/60 p-1 text-white ${className}`}>
      {options.map(([v, text]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => onPick(v)} className="min-h-11 min-w-11 cursor-pointer rounded px-3 font-semibold hover:bg-white/15 aria-checked:bg-white aria-checked:text-black">{text}</button>
      ))}
    </div>
  )
}

/** The drone's camera. The scene is the 3D practice yard; the pictures go to the real AI. */
export function DroneView({ flight, skew }: { flight: Flight; skew: number }) {
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLCanvasElement>(null)
  const marks = useRef<HTMLCanvasElement>(null)
  const site = useRef<Site | null>(null)
  const [zoom, setZoom] = useState(4)
  const [light, setLight] = useState<'day' | 'night'>('night')
  const [broken, setBroken] = useState(false)

  const mark = useCallback((_: HTMLCanvasElement, seen: Seen[]) => {
    const screen = marks.current
    if (!screen) return
    const pen = screen.getContext('2d')!
    pen.clearRect(0, 0, screen.width, screen.height)
    pen.strokeStyle = '#ffffff'
    pen.lineWidth = 4
    for (const { box, label } of seen) if (label === 'person') pen.strokeRect(box[0] * screen.width, box[1] * screen.height, (box[2] - box[0]) * screen.width, (box[3] - box[1]) * screen.height)
  }, [])
  const { link, saving, isFree, look } = useLookout(mark, 'drone', flight.id)

  // Read by the 3D loop, which starts once and outlives every render.
  const latest = useRef({ flight, skew, zoom })
  useEffect(() => { latest.current = { flight, skew, zoom } }, [flight, skew, zoom])

  const { scene } = flight
  useEffect(() => {
    let gone = false
    let made: Site | null = null
    const watcher = new ResizeObserver(([entry]) => made?.resize(entry.contentRect.width, entry.contentRect.height))
    import('../exercise/site').then(({ Site }) => {
      if (gone || !view.current || !stage.current) return
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
      made = new Site(view.current, calm)
      site.current = made
      made.someone(scene === 'guard' ? 'guard' : 'walking')
      const steer = () => {
        const { flight, skew, zoom } = latest.current
        const now = Date.now() + skew
        const { phase, way } = where(flight, now)
        const near = way * way * (3 - 2 * way)
        const turn = 0.6 + (calm ? 0 : (now - Date.parse(flight.launchedAt)) / 60_000) // slowly round the yard, to see behind things
        made!.fly(4 + (HEIGHT - 4) * Math.min(1, way * 4), AWAY + 80 * (1 - near), turn, phase === 'there' ? zoom : 1)
      }
      steer()
      watcher.observe(stage.current)
      let last = 0
      made.onFrame = () => {
        steer()
        if (performance.now() - last < 100 || !isFree()) return
        last = performance.now()
        const picture = Object.assign(document.createElement('canvas'), { width: 960, height: 540 })
        made!.photo(picture)
        look(picture)
      }
    }).catch(() => setBroken(true))
    return () => {
      gone = true
      watcher.disconnect()
      made?.dispose()
      site.current = null
    }
  }, [scene, isFree, look])
  useEffect(() => site.current?.setWeather(light), [light])

  return (
    <div ref={stage} className="relative aspect-video overflow-hidden rounded-md bg-black">
      <canvas ref={view} className="absolute inset-0 size-full" role="img" aria-label={`Live view from ${flight.drone}`} />
      <canvas ref={marks} width={960} height={540} className="absolute inset-0 size-full" aria-hidden="true" />
      <Pick label="Light" value={light} options={[['day', 'Day'], ['night', 'Night']]} onPick={setLight} className="left-3" />
      <Pick label="Zoom" value={zoom} options={ZOOMS.map((z) => [z, `${z}x`])} onPick={setZoom} className="right-3" />
      {broken && <p role="alert" className="absolute inset-0 grid place-items-center px-6 text-center">This browser can’t draw the 3D view.</p>}
      {link === 'offline' && <p role="alert" className="absolute inset-x-0 bottom-0 bg-black/75 px-4 py-2">The AI is offline. You can still watch.</p>}
      {!saving && <p role="alert" className="absolute inset-x-0 bottom-0 bg-black/75 px-4 py-2">What the AI sees can’t be saved right now.</p>}
    </div>
  )
}
