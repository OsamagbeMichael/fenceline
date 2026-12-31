'use client'

import { useEffect, useRef } from 'react'
import { calm, useMap } from '@/components/use-map'
import { placeText } from '@/lib/describe'
import type { Incident, Unit } from '@/lib/types'

/** The operation's units and incidents on a street map. */
export function OperationMap({ units, incidents }: { units: Unit[]; incidents: Incident[] }) {
  const box = useRef<HTMLDivElement>(null)
  const facts = JSON.stringify([
    ...incidents.filter((i) => i.lat !== null).map((i) => ({ text: placeText(i), look: 'spot', at: [i.lng, i.lat] })),
    ...units.map((u) => ({ text: u.name, look: u.incident ? 'busy' : 'free', at: [u.lng, u.lat] })),
  ])
  const { map, failed } = useMap(box, { cooperativeGestures: true })

  useEffect(() => {
    if (!map) return
    const tags = JSON.parse(facts) as { text: string; look: string; at: [number, number] }[]
    let gone = false
    let made: { remove(): void }[] = []
    import('maplibre-gl').then(({ LngLatBounds, Marker }) => {
      if (gone || !tags.length) return
      made = tags.map(({ text, look, at }) => {
        const el = document.createElement('div')
        el.className = `map-tag map-tag-${look}`
        el.textContent = text
        return new Marker({ element: el, anchor: look === 'spot' ? 'top' : 'bottom' }).setLngLat(at).addTo(map)
      })
      map.fitBounds(tags.reduce((b, t) => b.extend(t.at), new LngLatBounds()), { padding: 70, maxZoom: 14, animate: !calm() })
    })
    return () => { gone = true; made.forEach((m) => m.remove()) }
  }, [map, facts])

  return (
    <div className="relative h-80 overflow-hidden rounded-md bg-raised">
      <div ref={box} className="size-full" role="application" aria-label="Map of units and incidents in this operation" />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The street map didn’t load.</p>}
    </div>
  )
}
