/** Map maths. Pure functions, so every case is quick to test. */

export type LatLng = { lat: number; lng: number }
type Ring = [number, number][] // [lng, lat], the order GeoJSON uses
export type Shape = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }

/** Kilometres between two places, over the curve of the Earth (the haversine formula). */
export function km(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}

/** The same ray casting as detector/fenceline/zone.py: count the edges crossed, odd means inside. */
function inRing({ lat, lng }: LatLng, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i]
    const [x2, y2] = ring[j]
    if (y1 > lat !== y2 > lat && lng < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) inside = !inside
  }
  return inside
}

export function inShape(at: LatLng, shape: Shape): boolean {
  const parts = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates
  // The first ring is the edge. Any others are holes in it.
  return parts.some(([edge, ...holes]) => inRing(at, edge) && !holes.some((hole) => inRing(at, hole)))
}

/** The closest free one. `null` if none is free. */
export function nearest<T extends LatLng & { incident: string | null }>(units: T[], to: LatLng): T | null {
  const free = units.filter((u) => u.incident === null)
  return free.length ? free.reduce((best, u) => (km(u, to) < km(best, to) ? u : best)) : null
}

/**
 * If a vehicle seen at `a` then `b` keeps going straight, which state does it enter next, and how far is that?
 * Looks up to `limit` km ahead. A straight line is only a hint, which is why a person approves every handover.
 */
export function crossing(
  a: LatLng, b: LatLng, stateAt: (p: LatLng) => string | null, limit = 60,
): { from: string; to: string; km: number } | null {
  const from = stateAt(b)
  const moved = km(a, b)
  if (!from || moved < 0.5) return null // hardly moved, so there is no direction to follow
  for (let ahead = 1; ahead <= limit; ahead++) {
    const t = ahead / moved
    const to = stateAt({ lat: b.lat + (b.lat - a.lat) * t, lng: b.lng + (b.lng - a.lng) * t })
    if (to && to !== from) return { from, to, km: ahead }
  }
  return null
}

/** A random spot inside a shape: throw darts at the box around it until one lands inside. */
export function spotIn(shape: Shape, random: () => number): LatLng {
  const points = (shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates).flatMap((part) => part[0])
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  for (;;) {
    const at = { lng: west + random() * (east - west), lat: south + random() * (north - south) }
    if (inShape(at, shape)) return at
  }
}
