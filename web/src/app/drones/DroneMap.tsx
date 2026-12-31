'use client'

import type { GeoJSONSource } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { calm, useMap } from '@/components/use-map'
import { where } from '@/lib/drone-rules'
import type { Drone, Flight } from '@/lib/drones'
import type { LatLng } from '@/lib/geo'

type Tag = { id: string; text: string; look: string; at: (now: number) => LatLng }

/** Where the drones are. A drone in the air moves smoothly, because its place is worked out from the time. */
export function DroneMap({ drones, flights, target, className }: { drones: Drone[]; flights: Flight[]; target: LatLng | null; className: string }) {
  const flying = flights.filter((f) => drones.some((d) => d.flightId === f.id))
  // Show the flights and the chosen place, with the drones close enough to matter.
  const corners = [...flying.flatMap((f) => [f.from, f.to]), ...(target ? [target] : [])]
  const near = target ? drones.filter((d) => Math.abs(d.lat - target.lat) + Math.abs(d.lng - target.lng) < 0.1) : []
  const points = [...corners, ...near]
  const bounds = JSON.stringify(points.length ? [Math.min(...points.map((p) => p.lng)), Math.min(...points.map((p) => p.lat)), Math.max(...points.map((p) => p.lng)), Math.max(...points.map((p) => p.lat))] : null)
  const box = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(box, points.length ? { bounds: JSON.parse(bounds), fitBoundsOptions: { padding: 60, maxZoom: 16 } } : {})

  const facts = JSON.stringify({
    flying,
    target,
    idle: drones.filter((d) => !flying.some((f) => f.unitId === d.id)).map(({ id, name, lat, lng }) => ({ id, name, lat, lng })),
  })
  useEffect(() => {
    if (!map) return
    const { flying, target, idle } = JSON.parse(facts) as { flying: Flight[]; target: LatLng | null; idle: (LatLng & { id: string; name: string })[] }
    const tags: Tag[] = [
      ...(target ? [{ id: 'target', text: 'Look here', look: 'spot', at: () => target }] : []),
      ...flying.map((f) => ({ id: `to-${f.id}`, text: 'Look here', look: 'spot', at: () => f.to })),
      ...idle.map((d) => ({ id: d.id, text: d.name, look: 'free', at: () => d })),
      ...flying.map((f) => ({ id: f.unitId, text: f.drone, look: 'camera', at: (now: number) => where(f, now).at })),
    ]
    const routes = {
      type: 'FeatureCollection' as const,
      features: flying.map((f) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: [[f.from.lng, f.from.lat], [f.to.lng, f.to.lat]] } })),
    }
    if (map.getSource('routes')) (map.getSource('routes') as GeoJSONSource).setData(routes)
    else {
      map.addSource('routes', { type: 'geojson', data: routes })
      map.addLayer({ id: 'routes', type: 'line', source: 'routes', paint: { 'line-color': '#1b1d1a', 'line-width': 3, 'line-dasharray': [2, 1.5] } })
    }
    let gone = false
    let timer: ReturnType<typeof setInterval>
    let made: { remove(): void }[] = []
    import('maplibre-gl').then(({ Marker }) => {
      if (gone) return
      const markers = tags.map((t) => {
        const el = document.createElement('div')
        el.className = `map-tag map-tag-${t.look}`
        el.textContent = t.text
        const { lat, lng } = t.at(Date.now())
        return { t, marker: new Marker({ element: el, anchor: t.look === 'spot' ? 'top' : 'bottom' }).setLngLat([lng, lat]).addTo(map) }
      })
      made = markers.map((m) => m.marker)
      if (flying.length) timer = setInterval(() => {
        for (const { t, marker } of markers) { const { lat, lng } = t.at(Date.now()); marker.setLngLat([lng, lat]) }
      }, 200)
    })
    return () => { gone = true; clearInterval(timer); made.forEach((m) => m.remove()) }
  }, [map, facts])

  useEffect(() => {
    const b = JSON.parse(bounds)
    if (map && b) map.fitBounds(b, { padding: 60, maxZoom: 16, animate: !calm() })
  }, [map, bounds])

  return (
    <div className={`relative overflow-hidden rounded-md bg-raised ${className}`}>
      <div ref={box} className="absolute! inset-0" role="application" aria-label={`Map of ${drones.map((d) => d.name).join(', ')}`} />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The street map didn’t load. Sending a drone still works.</p>}
    </div>
  )
}
