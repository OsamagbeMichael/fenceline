'use client'

import type { GeoJSONSource } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { calm, NIGERIA, useMap } from '@/components/use-map'
import type { LatLng } from '@/lib/geo'
import type { Incident } from '@/lib/types'

const NOTHING = { type: 'FeatureCollection' as const, features: [] }
const feature = (geometry: object, properties = {}) => ({ type: 'Feature' as const, properties, geometry }) as GeoJSON.Feature

/** The ground a route covers: a ring of points `km` around each point, and a band along each leg. */
function band(points: LatLng[], km: number): GeoJSON.Feature[] {
  const y = km / 111.2
  const ring = (p: LatLng) => Array.from({ length: 49 }, (_, i) => {
    const turn = (i / 48) * 2 * Math.PI
    return [p.lng + (Math.cos(turn) * y) / Math.cos((p.lat * Math.PI) / 180), p.lat + Math.sin(turn) * y]
  })
  const legs = points.slice(1).map((b, i) => {
    const a = points[i]
    const squash = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180)
    const [dx, dy] = [(b.lng - a.lng) * squash, b.lat - a.lat]
    const long = Math.hypot(dx, dy) || 1
    const [ox, oy] = [((-dy / long) * y) / squash, (dx / long) * y]
    return [[a.lng + ox, a.lat + oy], [b.lng + ox, b.lat + oy], [b.lng - ox, b.lat - oy], [a.lng - ox, a.lat - oy], [a.lng + ox, a.lat + oy]]
  })
  // One shape made of overlapping parts, drawn at full strength in a single layer so the overlaps don't show.
  return [...points.map(ring), ...legs].map((edge) => feature({ type: 'Polygon', coordinates: [edge] }))
}

type Props = { points: LatLng[]; km: number; area: { state: string; lga: string | null } | null; incidents: Incident[]; onSpot: ((at: LatLng) => void) | null }

export function WatchMap({ points, km, area, incidents, onSpot }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { map, failed } = useMap(box, { fitBoundsOptions: { padding: 16 } })
  const click = useRef(onSpot)
  useEffect(() => { click.current = onSpot })

  useEffect(() => {
    if (!map) return
    const layers = map.getStyle().layers
    const above = layers.find((l) => l.type === 'symbol')?.id
    const roads = layers.find((l) => l.type === 'line' && /highway|road|tunnel/.test(l.id))?.id ?? above // the band goes under the roads, or you couldn't follow them
    map.addSource('states', { type: 'geojson', data: '/geo/states.json', attribution: 'Boundaries: <a href="https://www.geoboundaries.org">geoBoundaries</a>, GRID3 (CC BY 4.0)' })
    for (const id of ['area', 'route', 'dots']) map.addSource(id, { type: 'geojson', data: NOTHING })
    map.addLayer({ id: 'state-lines', type: 'line', source: 'states', paint: { 'line-color': '#8fb3bc', 'line-width': 1 } }, above)
    map.addLayer({ id: 'area', type: 'fill', source: 'area', paint: { 'fill-color': '#c3d5d9', 'fill-antialias': false } }, roads)
    map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#1b4b59', 'line-width': 3 } })
    map.addLayer({ id: 'dots', type: 'circle', source: 'dots', paint: {
      'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
      'circle-color': ['case', ['==', ['get', 'priority'], 'high'], '#c42b10', '#1b1d1a'],
    } })
    map.on('click', (e) => click.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }))
    map.on('mousemove', () => { map.getCanvas().style.cursor = click.current ? 'crosshair' : '' })
  }, [map])

  const line = JSON.stringify(points)
  const { state, lga } = area ?? { state: null, lga: null }
  const drawing = onSpot !== null
  useEffect(() => {
    if (!map) return
    const at = JSON.parse(line) as LatLng[]
    const shape = map.getSource('area') as GeoJSONSource
    ;(map.getSource('route') as GeoJSONSource).setData({ type: 'FeatureCollection', features: at.length > 1 ? [feature({ type: 'LineString', coordinates: at.map((p) => [p.lng, p.lat]) })] : [] })
    const fit = (features: GeoJSON.Feature[]) => {
      const all = features.flatMap((f) => (f.geometry as GeoJSON.Polygon).coordinates.flat(3 as 1)) as unknown as number[]
      const [lngs, lats] = [all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2 === 1)]
      map.fitBounds([Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)], { padding: 40, maxZoom: 11, animate: !calm(), duration: 700 })
    }
    if (at.length) {
      const features = band(at, km)
      shape.setData({ type: 'FeatureCollection', features })
      if (!drawing) fit(features) // while you are clicking, the map must stay still
      return
    }
    if (!state) {
      shape.setData(NOTHING)
      if (!drawing) map.fitBounds(NIGERIA, { padding: 16, animate: !calm() })
      return
    }
    let stale = false
    fetch(lga ? `/geo/lga/${state}.json` : '/geo/states.json').then((r) => r.json()).then((all: GeoJSON.FeatureCollection) => {
      if (stale) return
      const features = all.features.filter((f) => (lga ? f.properties?.name === lga : f.properties?.code === state))
      shape.setData({ type: 'FeatureCollection', features })
      if (features.length) fit(features)
    }).catch(() => {})
    return () => { stale = true }
  }, [map, line, km, state, lga, drawing])

  useEffect(() => {
    if (!map) return
    ;(map.getSource('dots') as GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: incidents.filter((i) => i.lat !== null).map((i) => feature({ type: 'Point', coordinates: [i.lng, i.lat] }, { priority: i.priority })),
    })
  }, [map, incidents])

  // Numbered markers while drawing, so the order is clear.
  useEffect(() => {
    if (!map || !drawing) return
    let gone = false
    let made: { remove(): void }[] = []
    import('maplibre-gl').then(({ Marker }) => {
      if (gone) return
      made = (JSON.parse(line) as LatLng[]).map((p, i) => {
        const element = document.createElement('div')
        element.className = 'map-tag map-tag-busy'
        element.textContent = String(i + 1)
        return new Marker({ element }).setLngLat([p.lng, p.lat]).addTo(map)
      })
    })
    return () => { gone = true; made.forEach((m) => m.remove()) }
  }, [map, line, drawing])

  return (
    <div className="relative min-h-[50dvh] overflow-hidden rounded-md bg-raised lg:min-h-0">
      <div ref={box} className="absolute! inset-0" role="application" aria-label="Map of the watched place" />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The street map didn’t load. The list beside it still works.</p>}
    </div>
  )
}
