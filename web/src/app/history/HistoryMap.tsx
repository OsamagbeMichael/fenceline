'use client'

import type { GeoJSONSource } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { calm, NIGERIA, useMap } from '@/components/use-map'

/** Every event with an exact place. Bigger means more deaths there. */
export function HistoryMap({ query, whole }: { query: string; whole: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(box, { fitBoundsOptions: { padding: 12 }, cooperativeGestures: true })

  useEffect(() => {
    if (!map) return
    map.addSource('states', { type: 'geojson', data: '/geo/states.json', attribution: 'Boundaries: <a href="https://www.geoboundaries.org">geoBoundaries</a>, GRID3 (CC BY 4.0). Events: <a href="https://ucdp.uu.se">UCDP</a> (CC BY 4.0)' })
    map.addSource('events', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
    const above = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
    map.addLayer({ id: 'state-lines', type: 'line', source: 'states', paint: { 'line-color': '#8fb3bc', 'line-width': 1 } }, above)
    map.addLayer({ id: 'events', type: 'circle', source: 'events', paint: {
      // The area of the dot follows the number of deaths, so 100 looks 100 times 1 and not 10,000 times.
      'circle-radius': ['interpolate', ['linear'], ['zoom'],
        5, ['min', 26, ['+', 1.5, ['*', 0.55, ['sqrt', ['get', 'deaths']]]]],
        10, ['min', 60, ['+', 4, ['*', 1.6, ['sqrt', ['get', 'deaths']]]]]],
      'circle-color': '#1b4b59', 'circle-opacity': 0.6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 0.5,
    } }, above)
  }, [map])

  useEffect(() => {
    if (!map) return
    const stop = new AbortController()
    fetch(`/api/history?${query}`, { signal: stop.signal }).then((r) => r.json()).then((dots: [number, number, number][]) => {
      ;(map.getSource('events') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: dots.map(([lng, lat, deaths]) => ({ type: 'Feature', properties: { deaths }, geometry: { type: 'Point', coordinates: [lng, lat] } })),
      })
      const lngs = dots.map((d) => d[0]), lats = dots.map((d) => d[1])
      map.fitBounds(whole || !dots.length ? NIGERIA : [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)],
        { padding: whole ? 12 : 40, maxZoom: 10, animate: !calm(), duration: 700 })
    }).catch(() => {})
    return () => stop.abort()
  }, [map, query, whole])

  return (
    <div className="relative h-80 overflow-hidden rounded-md bg-raised lg:h-full lg:min-h-96">
      <div ref={box} className="absolute! inset-0" role="application" aria-label="Map of the events. The same places are listed beside it." />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The street map didn’t load. Everything else on this page still works.</p>}
    </div>
  )
}
