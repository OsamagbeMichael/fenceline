'use client'

import 'maplibre-gl/dist/maplibre-gl.css'
import type { Map as MapLibre, MapOptions } from 'maplibre-gl'
import { type RefObject, useEffect, useState } from 'react'

export type { MapLibre }
export const NIGERIA: [number, number, number, number] = [2.6, 4.1, 14.8, 14]

/** Starts a street map (OpenStreetMap data, free tiles from OpenFreeMap) in `box`. `map` is null until it's ready to draw on. */
export function useMap(box: RefObject<HTMLDivElement | null>, options: Partial<MapOptions> = {}) {
  const [map, setMap] = useState<MapLibre | null>(null)
  const [failed, setFailed] = useState(false)
  const [start] = useState(options) // only the first options count; later changes go through `map`

  useEffect(() => {
    let made: MapLibre | undefined
    let stopped = false
    // Loaded only when needed: the map library is the heaviest thing on the page.
    import('maplibre-gl')
      .then((maplibre) => {
        if (stopped || !box.current) return
        maplibre.setWorkerUrl('/maplibre-gl-worker.mjs') // copied into public/ by `npm run map-worker`
        const m = (made = new maplibre.Map({ container: box.current, style: 'https://tiles.openfreemap.org/styles/positron', bounds: NIGERIA, ...start }))
        m.addControl(new maplibre.NavigationControl({ showCompass: false }))
        m.on('error', () => { if (!m.isStyleLoaded()) setFailed(true) })
        m.on('load', () => {
          setFailed(false)
          setMap(m)
        })
      })
      .catch(() => setFailed(true))
    return () => {
      stopped = true
      made?.remove()
      setMap(null)
    }
  }, [box, start])
  return { map, failed }
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
