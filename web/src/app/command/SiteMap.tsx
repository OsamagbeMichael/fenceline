'use client'

import { useEffect, useRef } from 'react'
import { useMap } from '@/components/use-map'

/** A street map with a pin on the incident. */
export function SiteMap({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const box = useRef<HTMLDivElement>(null)
  // cooperativeGestures: scrolling the page doesn't get stuck zooming the map
  const { map, failed } = useMap(box, { bounds: undefined, center: [lng, lat], zoom: 13, cooperativeGestures: true })

  useEffect(() => {
    if (!map) return
    let remove = () => {}
    import('maplibre-gl').then(({ Marker }) => {
      const pin = new Marker({ color: '#c42b10' }).setLngLat([lng, lat]).addTo(map)
      pin.getElement().setAttribute('aria-label', name)
      remove = () => pin.remove()
      map.jumpTo({ center: [lng, lat] })
    })
    return () => remove()
  }, [map, lat, lng, name])

  return (
    <div className="relative h-64 overflow-hidden rounded-md bg-raised">
      <div ref={box} className="size-full" />
      {failed && <p className="absolute inset-0 grid place-items-center bg-raised px-4 text-center text-quiet">The map didn’t load. The place is {lat.toFixed(4)}, {lng.toFixed(4)}.</p>}
    </div>
  )
}
