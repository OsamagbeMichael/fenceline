import { km, type LatLng } from './geo'

/** The rules of flying. Pure functions of time, so the server and the browser always agree on where a drone is. */
export type DroneModel = { speed: number; minutes: number; chargeMinutes: number }
export type FlightTimes = { launchedAt: string; arrivesAt: string; turnsAt: string; landsAt: string; battery: number; from: LatLng; to: LatLng }

export const CLIMB = 6 // seconds straight up before it moves away
export const RESERVE = 0.2 // battery it must land with
export const LOOK = 60 // seconds. If it can't stay this long, it isn't worth sending

export const travel = (model: DroneModel, from: LatLng, to: LatLng) => CLIMB + (km(from, to) * 1000) / model.speed

/** Can it go there, look, and come home with battery to spare? `stay` is how many seconds it can look for. */
export function plan(model: DroneModel, battery: number, from: LatLng, to: LatLng): { ok: true; seconds: number; stay: number } | { ok: false; why: 'far' | 'battery' } {
  const seconds = travel(model, from, to)
  const stay = (charge: number) => (charge - RESERVE) * model.minutes * 60 - 2 * seconds
  if (stay(1) < LOOK) return { ok: false, why: 'far' } // not even with a full battery
  return stay(battery) < LOOK ? { ok: false, why: 'battery' } : { ok: true, seconds, stay: stay(battery) }
}

/** The one that gets there first. A person still decides whether to send it. */
export function quickest<T extends { plan: ReturnType<typeof plan>; busy: string | null }>(drones: T[]): T | null {
  return drones.reduce<T | null>((best, d) => (d.busy || !d.plan.ok ? best : best?.plan.ok && best.plan.seconds <= d.plan.seconds ? best : d), null)
}

export type Phase = 'out' | 'there' | 'back' | 'landed'
/** Where a flight is right now. `way` is 0 at home and 1 at the place. */
export function where(f: FlightTimes, now: number): { phase: Phase; way: number; at: LatLng; seconds: number } {
  const [launched, arrives, turns, lands] = [f.launchedAt, f.arrivesAt, f.turnsAt, f.landsAt].map((t) => Date.parse(t))
  const full = arrives - launched
  // Told to come back before it arrived: it goes home from wherever it had got to.
  const reached = Math.min(1, (turns - launched) / full)
  const [phase, time, end]: [Phase, number, number] =
    now >= lands ? ['landed', 0, now] : now >= turns ? ['back', lands - now, lands] : now >= arrives ? ['there', full, turns] : ['out', now - launched, arrives]
  const way = phase === 'back' ? (lands > turns ? (reached * time) / (lands - turns) : 0) : Math.max(0, time / full)
  // The climb happens over home, so the first seconds don't move it along the map.
  const climb = (CLIMB * 1000) / full
  const along = Math.max(0, (way - climb) / (1 - climb))
  return {
    phase, way, seconds: Math.max(0, (end - now) / 1000),
    at: { lat: f.from.lat + (f.to.lat - f.from.lat) * along, lng: f.from.lng + (f.to.lng - f.from.lng) * along },
  }
}

/** Telling it to come back now. It needs as long to get home as it took to get there. */
export function landing(f: Pick<FlightTimes, 'launchedAt' | 'arrivesAt'>, now: number): number {
  const launched = Date.parse(f.launchedAt)
  return now + Math.min(now - launched, Date.parse(f.arrivesAt) - launched)
}

/** Battery now: used in the air, filled again on the ground. */
export function battery(model: DroneModel, last: Pick<FlightTimes, 'launchedAt' | 'landsAt' | 'battery'> | null, now: number): number {
  if (!last) return 1
  const [launched, lands] = [Date.parse(last.launchedAt), Date.parse(last.landsAt)]
  const used = (Math.min(now, lands) - launched) / 60_000 / model.minutes
  const charged = Math.max(0, now - lands) / 60_000 / model.chargeMinutes
  return Math.min(1, Math.max(0, last.battery - used) + charged)
}
