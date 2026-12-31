import { km, type LatLng } from './geo'
import type { Incident, Kind } from './types'

/** A watch is a state, one local area in it, or a line of points with a width. Pure functions, no database. */
export type Watch = {
  id: number; name: string; kinds: Kind[]
  state: string | null; lga: string | null
  points: LatLng[] | null; km: number | null
}

/** Kilometres from a place to the nearest part of a straight line between two others. */
export function kmToLine(p: LatLng, a: LatLng, b: LatLng): number {
  // Flatten this small piece of the Earth: one degree of longitude is shorter away from the equator.
  const squash = Math.cos((p.lat * Math.PI) / 180)
  const [bx, by] = [(b.lng - a.lng) * squash, b.lat - a.lat]
  const [px, py] = [(p.lng - a.lng) * squash, p.lat - a.lat]
  const length = bx * bx + by * by
  // How far along the line the nearest point is: 0 is the start, 1 is the end, and it can't go past either.
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / length))
  return km(p, { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t })
}

/** Which leg of the route a place is on, or null if it's too far from all of them. A single point counts as leg 0. */
export function legOf(p: LatLng, points: LatLng[], width: number): number | null {
  const away = points.length === 1 ? [km(p, points[0])] : points.slice(1).map((b, i) => kmToLine(p, points[i], b))
  const best = away.indexOf(Math.min(...away)) // each place is counted once, on its closest leg
  return away[best] <= width ? best : null
}

export function inWatch(i: Pick<Incident, 'kind' | 'state' | 'lga' | 'lat' | 'lng' | 'guessed'>, w: Omit<Watch, 'id' | 'name'>): boolean {
  if (w.kinds.length && !w.kinds.includes(i.kind)) return false
  // The middle of a state says nothing about a road through it, so a guessed position never sets off a route.
  if (w.points) return i.lat !== null && !i.guessed && legOf({ lat: i.lat, lng: i.lng! }, w.points, w.km!) !== null
  return i.state === w.state && (!w.lga || i.lga === w.lga)
}

export const routeKm = (points: LatLng[]) => points.slice(1).reduce((sum, p, i) => sum + km(points[i], p), 0)
