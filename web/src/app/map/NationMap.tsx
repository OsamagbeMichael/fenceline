'use client'

import type { ExpressionSpecification, GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl'
import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { calm, NIGERIA, useMap } from '@/components/use-map'
import type { LatLng } from '@/lib/geo'
import type { Camera, Incident, Unit } from '@/lib/types'
import { KIND_TEXT } from '@/lib/workflow'
import type { State } from './MapDesk'

type Props = {
  states: (State & { open: number })[]; state: State | null; incidents: Incident[]; units: Unit[]; cameras: Camera[]
  spot: LatLng | null; onSpot: ((at: LatLng) => void) | null; onState: (code: string) => void
}
// One colour, light to dark: more open incidents means darker.
const SHADES = ['#dfe7e8', '#a9c3c9', '#6f9aa5', '#3d717f', '#1b4b59']
const STEPS = [1, 2, 3, 5]
const shade = (n: number) => SHADES[STEPS.filter((s) => n >= s).length]
const NOTHING = { type: 'FeatureCollection' as const, features: [] }

/** Colours each area by how many incidents are open in it. */
function fill(key: string, counts: Map<string, number>): ExpressionSpecification | string {
  const pairs = [...counts].flatMap(([name, n]) => [name, shade(n)])
  return pairs.length ? (['match', ['get', key], ...pairs, SHADES[0]] as unknown as ExpressionSpecification) : SHADES[0]
}
function count(values: (string | null)[]) {
  const counts = new Map<string, number>()
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  return counts
}

export function NationMap({ states, state, incidents, units, cameras, spot, onSpot, onState }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(box, { fitBoundsOptions: { padding: 16 } })
  const router = useRouter()
  const act = useRef({ onSpot, onState, state })
  useEffect(() => { act.current = { onSpot, onState, state } })

  // The layers, once.
  useEffect(() => {
    if (!map) return
    const above = map.getStyle().layers.find((l) => l.type === 'symbol')?.id // keep town names on top
    map.addSource('states', { type: 'geojson', data: '/geo/states.json', attribution: 'Boundaries: <a href="https://www.geoboundaries.org">geoBoundaries</a>, GRID3 (CC BY 4.0)' })
    map.addSource('lgas', { type: 'geojson', data: NOTHING })
    map.addSource('incidents', { type: 'geojson', data: NOTHING })
    map.addLayer({ id: 'states', type: 'fill', source: 'states', paint: { 'fill-color': SHADES[0], 'fill-opacity': 0.8 } }, above)
    map.addLayer({ id: 'lgas', type: 'fill', source: 'lgas', paint: { 'fill-color': SHADES[0], 'fill-opacity': 0.8 } }, above)
    map.addLayer({ id: 'lga-lines', type: 'line', source: 'lgas', paint: { 'line-color': '#fff', 'line-width': 1 } }, above)
    map.addLayer({ id: 'state-lines', type: 'line', source: 'states', paint: { 'line-color': '#fff', 'line-width': 2 } }, above)
    map.addLayer({
      id: 'incidents', type: 'circle', source: 'incidents',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 5, 10, 9],
        'circle-color': ['case', ['==', ['get', 'priority'], 'high'], '#c42b10', '#1b1d1a'],
        'circle-opacity': ['case', ['get', 'guessed'], 0.45, 1], // faint: nobody gave an exact place
        'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
      },
    })
    const click = (e: MapLayerMouseEvent) => {
      const { onSpot, onState, state } = act.current
      if (onSpot) return onSpot({ lat: e.lngLat.lat, lng: e.lngLat.lng })
      const [dot] = map.queryRenderedFeatures(e.point, { layers: ['incidents'] })
      if (dot) return router.push(`/command?incident=${dot.properties.id}`)
      const [area] = map.queryRenderedFeatures(e.point, { layers: ['states'] })
      if (area && area.properties.code !== state?.code) onState(area.properties.code)
    }
    map.on('click', click)
    map.on('mousemove', (e) => {
      const over = map.queryRenderedFeatures(e.point, { layers: ['incidents', 'states'] }).length > 0
      map.getCanvas().style.cursor = act.current.onSpot ? 'crosshair' : over ? 'pointer' : ''
    })
  }, [map, router])

  // The colours and dots, whenever the numbers change.
  useEffect(() => {
    if (!map) return
    map.setPaintProperty('states', 'fill-color', fill('code', count(incidents.map((i) => i.state))))
    map.setPaintProperty('lgas', 'fill-color', fill('name', count(incidents.filter((i) => i.state === state?.code).map((i) => i.lga))))
    ;(map.getSource('incidents') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: incidents.filter((i) => i.lat !== null).map((i) => ({
        type: 'Feature', properties: { id: i.id, priority: i.priority, guessed: i.guessed }, geometry: { type: 'Point', coordinates: [i.lng!, i.lat!] },
      })),
    })
  }, [map, incidents, state?.code])

  // Fly to a state and show its local government areas.
  useEffect(() => {
    if (!map) return
    const lgas = map.getSource('lgas') as GeoJSONSource
    map.setFilter('states', state ? ['!=', ['get', 'code'], state.code] : null) // its local areas are coloured instead
    if (!state) {
      lgas.setData(NOTHING)
      map.fitBounds(NIGERIA, { padding: 16, animate: !calm() })
      return
    }
    let stale = false
    fetch(`/geo/lga/${state.code}.json`).then((r) => r.json()).then((areas) => {
      if (stale) return
      lgas.setData(areas)
      const points = areas.features.flatMap((f: { geometry: { coordinates: unknown[] } }) => f.geometry.coordinates.flat(3)) as number[]
      const lng = points.filter((_, i) => i % 2 === 0)
      const lat = points.filter((_, i) => i % 2 === 1)
      map.fitBounds([Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)], { padding: 24, animate: !calm(), duration: 900 })
    }).catch(() => {})
    return () => { stale = true }
  }, [map, state])

  // Units and cameras: labelled markers, so nobody has to learn a code of colours.
  const markers = JSON.stringify([
    ...units.map((u) => ({ id: u.id, lat: u.lat, lng: u.lng, text: u.name, look: u.incident ? 'busy' : 'free' })),
    ...cameras.filter((c) => c.lat !== null).map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, text: `${c.name} camera`, look: 'camera' })),
    ...(spot ? [{ id: 'spot', ...spot, text: 'Here', look: 'spot' }] : []),
  ])
  const near = state !== null
  useEffect(() => {
    if (!map) return
    let gone = false
    let made: { remove(): void }[] = []
    import('maplibre-gl').then(({ Marker }) => {
      if (gone) return
      made = (JSON.parse(markers) as { id: string; lat: number; lng: number; text: string; look: string }[]).map((m) => {
        const el = document.createElement('div')
        el.className = `map-tag map-tag-${m.look}`
        el.title = m.text
        if (near || m.look === 'spot') el.textContent = m.text // names only when zoomed in, or they cover each other
        return new Marker({ element: el, anchor: 'center' }).setLngLat([m.lng, m.lat]).addTo(map)
      })
    })
    return () => {
      gone = true
      made.forEach((m) => m.remove())
    }
  }, [map, markers, near])

  const summary = states.filter((s) => s.open).slice(0, 5).map((s) => `${s.name} ${s.open}`).join(', ')
  const worst = incidents.find((i) => i.priority === 'high')
  return (
    <div className="flex min-h-[60dvh] flex-col gap-2 lg:min-h-0">
      <div className="relative grow overflow-hidden rounded-md bg-raised">
        <div ref={box} className="absolute! inset-0" role="application" aria-label={`Map of open incidents. ${summary}${worst ? `. High priority: ${KIND_TEXT[worst.kind]}` : ''}`} />
        {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The street map didn’t load. The list beside it still works.</p>}
      </div>
      <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-quiet">
        <li className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-[#c42b10]" />High priority</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded-full bg-ink" />Other incident</li>
        <li className="flex items-center gap-1.5"><span className="map-tag map-tag-free" />Free unit</li>
        <li className="flex items-center gap-1.5"><span className="map-tag map-tag-busy" />Unit on a job</li>
        <li className="flex items-center gap-1.5"><span className="map-tag map-tag-camera" />Camera</li>
        <li className="flex items-center gap-1">Open incidents, 0 {SHADES.map((c) => <span key={c} className="h-3 w-5" style={{ background: c }} />)} 5 or more</li>
      </ul>
    </div>
  )
}
