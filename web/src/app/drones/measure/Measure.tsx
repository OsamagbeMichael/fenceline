'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Site, Weather } from '../../exercise/site'
import { type Seen, useLookout } from '../../exercise/use-lookout'
import type { Box } from '@/lib/types'

const HEIGHTS = [15, 25, 40]
const DOWN = 50 // degrees the camera looks down: 30 and 75 did no better
const ZOOMS = [1, 2, 4]
const POSES = ['still', 'guard', 'lying'] as const
const LIGHT: Weather[] = ['day', 'night']
const TURNS = 12 // views around the person, and as many ways for them to face

function overlap(a: Box, b: Box) {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (w <= 0 || h <= 0) return 0
  const area = (r: Box) => (r[2] - r[0]) * (r[3] - r[1])
  return (w * h) / (area(a) + area(b) - w * h)
}

/** Takes a picture from every height and zoom, asks the AI, and compares its answer with where the person really is. */
export function Measure() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const answer = useRef<((seen: Seen[]) => void) | null>(null)
  const { link, isFree, look } = useLookout(useCallback((_, seen) => answer.current?.(seen), []), 'drone')
  const [rows, setRows] = useState<string[]>([])

  useEffect(() => {
    if (link !== 'ready') return
    let site: Site | null = null
    let stop = false
    ;(async () => {
      const { Site } = await import('../../exercise/site')
      if (stop || !canvas.current) return
      site = new Site(canvas.current, true)
      site.resize(960, 540)
      const table: string[] = []
      for (const light of LIGHT) for (const pose of POSES) for (const height of HEIGHTS) for (const zoom of ZOOMS) {
        let found = 0, wrong = 0, tall = 0
        for (let i = 0; i < TURNS && !stop; i++) {
          site.setWeather(light)
          site.someone(pose)
          site.face(i * 2.4)
          site.fly(height, height / Math.tan((DOWN * Math.PI) / 180), (i * Math.PI * 2) / TURNS, zoom)
          site.step(0.016)
          const picture = Object.assign(document.createElement('canvas'), { width: 960, height: 540 })
          site.photo(picture, true)
          const real = site.truth()
          tall += (real[3] - real[1]) * 540
          while (!isFree()) await new Promise((r) => setTimeout(r, 5))
          const seen = await new Promise<Seen[]>((done) => { answer.current = done; look(picture) })
          const people = seen.filter((s) => s.label === 'person')
          if (people.some((s) => overlap(s.box, real) >= 0.3)) found++
          wrong += people.filter((s) => overlap(s.box, real) < 0.05).length
        }
        if (stop) return
        table.push([light, pose, `${height} m`, `${zoom}x zoom`, `${found}/${TURNS} found`, `${wrong} wrong`, `${Math.round(tall / TURNS)} px`].join(' | '))
        setRows([...table])
      }
      setRows([...table, 'done'])
    })()
    return () => { stop = true; site?.dispose() }
  }, [link, isFree, look])

  return (
    <main className="p-6">
      <canvas ref={canvas} className="aspect-video w-full max-w-2xl" />
      <pre id="results">{rows.join('\n')}</pre>
    </main>
  )
}
