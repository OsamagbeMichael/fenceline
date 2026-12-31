import { describe, expect, test } from 'vitest'
import { battery, CLIMB, type FlightTimes, landing, plan, quickest, where } from './drone-rules'

const model = { speed: 10, minutes: 20, chargeMinutes: 60 }
const home = { lat: 9, lng: 7 }
const place = { lat: 9.009, lng: 7 } // 1 km north
const iso = (s: number) => new Date(s * 1000).toISOString()
const flight = (over: Partial<FlightTimes> = {}): FlightTimes => ({
  launchedAt: iso(0), arrivesAt: iso(100), turnsAt: iso(500), landsAt: iso(600), battery: 1, from: home, to: place, ...over,
})

describe('can it go?', () => {
  test('one kilometre at ten metres a second, plus the climb', () => {
    const p = plan(model, 1, home, place)
    expect(p.ok && Math.round(p.seconds)).toBe(100 + CLIMB)
  })
  test('it keeps a fifth of the battery to land with', () => {
    const p = plan(model, 1, home, place)
    expect(p.ok && Math.round(p.stay)).toBe(960 - 2 * (100 + CLIMB))
  })
  test('a low battery and a place too far are different problems', () => {
    expect(plan(model, 0.35, home, place)).toEqual({ ok: false, why: 'battery' })
    expect(plan(model, 1, home, { lat: 9.1, lng: 7 })).toEqual({ ok: false, why: 'far' })
  })
  test('the quickest free one is suggested', () => {
    const p = (seconds: number) => ({ ok: true as const, seconds, stay: 100 })
    const all = [{ id: 'a', busy: null, plan: p(50) }, { id: 'b', busy: 'In the air', plan: p(5) }, { id: 'c', busy: null, plan: p(30) }, { id: 'd', busy: null, plan: { ok: false as const, why: 'far' as const } }]
    expect(quickest(all)?.id).toBe('c')
    expect(quickest(all.slice(1, 2))).toBeNull()
  })
})

describe('where is it?', () => {
  const at = (s: number, f = flight()) => where(f, s * 1000)
  test('out, there, back, landed', () => {
    expect([50, 200, 550, 600].map((s) => at(s).phase)).toEqual(['out', 'there', 'back', 'landed'])
    expect(at(200)).toMatchObject({ way: 1, at: place, seconds: 300 })
    expect(at(550).way).toBeCloseTo(0.5)
  })
  test('it climbs before it moves', () => {
    expect(at(CLIMB - 1).at).toEqual(home)
    expect(at(CLIMB + 10).at.lat).toBeGreaterThan(home.lat)
  })
  test('called back halfway, it turns round where it is', () => {
    const f = { launchedAt: iso(0), arrivesAt: iso(100) }
    expect(landing(f, 40_000)).toBe(80_000)
    expect(landing(f, 300_000)).toBe(400_000)
    const early = flight({ turnsAt: iso(40), landsAt: iso(80) })
    expect(at(39.99, early).way).toBeCloseTo(0.4, 2)
    expect(at(40, early).way).toBeCloseTo(0.4, 2) // no jump
    expect(at(60, early).way).toBeCloseTo(0.2, 2)
  })
  test('called back the moment it took off', () => expect(at(0, flight({ turnsAt: iso(0), landsAt: iso(0) })).phase).toBe('landed'))
})

test('the battery runs down in the air and fills on the ground', () => {
  const last = flight()
  expect(battery(model, null, 0)).toBe(1)
  expect(battery(model, last, 300_000)).toBeCloseTo(0.75)
  expect(battery(model, last, 600_000)).toBeCloseTo(0.5)
  expect(battery(model, last, 600_000 + 15 * 60_000)).toBeCloseTo(0.75)
  expect(battery(model, last, 600_000 + 5 * 3_600_000)).toBe(1)
})
