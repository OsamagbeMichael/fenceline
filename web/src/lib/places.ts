import 'server-only'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { inShape, type LatLng, type Shape } from './geo'

/** Real boundaries of the 36 states, the FCT and all 774 local government areas. Made by db/make_geo.py. */
type Area = { properties: { code?: string; name: string; lat: number; lng: number }; geometry: Shape }
const cache = new Map<string, Area[]>()
function read(file: string): Area[] {
  let areas = cache.get(file)
  if (!areas) cache.set(file, (areas = JSON.parse(readFileSync(join(process.cwd(), 'public/geo', file), 'utf8')).features as Area[]))
  return areas
}

export const STATES = () => read('states.json').map(({ properties: p }) => ({ code: p.code!, name: p.name, lat: p.lat, lng: p.lng }))
export const isState = (code: string) => STATES().some((s) => s.code === code)
export const stateAt = (at: LatLng) => read('states.json').find((a) => inShape(at, a.geometry))?.properties.code ?? null
export const lgas = (code: string) => (isState(code) ? read(`lga/${code}.json`).map((a) => a.properties.name) : [])

/** The middle of a local area, or of the state when the area isn't known. */
export function centreOf(code: string, lga: string | null): LatLng | { lat: null; lng: null } {
  const area = (lga && isState(code) && read(`lga/${code}.json`).find((a) => a.properties.name === lga)?.properties) || STATES().find((s) => s.code === code)
  return area ? { lat: area.lat, lng: area.lng } : { lat: null, lng: null }
}

export const lgaShapes = (code: string) => (isState(code) ? read(`lga/${code}.json`).map((a) => ({ name: a.properties.name, geometry: a.geometry })) : [])

export function placeOf(at: LatLng): { state: string | null; lga: string | null } {
  const state = stateAt(at)
  if (!state) return { state: null, lga: null }
  return { state, lga: read(`lga/${state}.json`).find((a) => inShape(at, a.geometry))?.properties.name ?? null }
}
