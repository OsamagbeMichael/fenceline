import { describe, expect, test } from 'vitest'
import { confidence, type Evidence } from './confidence'
import { toCsv, toGeoJson } from './export'
import { eventText } from './history-text'
import { dates, readQuestion } from './question'
import { inWatch, kmToLine, legOf, routeKm } from './watch'

describe('how sure we are', () => {
  const level = (e: Partial<Evidence>) => confidence({ source: 'tip', outcome: null, phones: 0, unsigned: 0, ...e }).level
  test('one person can’t make their own report look certain', () => {
    expect(level({ phones: 1 })).toBe('unconfirmed')
    expect(level({ unsigned: 6 })).toBe('unconfirmed') // six web reports could all be one person
    expect(level({ phones: 1, unsigned: 3 })).toBe('unconfirmed') // so could these
    expect(level({ phones: 2 })).toBe('likely')
  })
  test('what the officer found beats everything before it', () => {
    expect(level({ phones: 9, outcome: 'False report' })).toBe('false')
    expect(level({ source: 'camera', outcome: 'Authorised person' })).toBe('false')
    expect(level({ source: 'camera', outcome: 'Nobody found' })).toBe('unconfirmed')
    expect(level({ phones: 1, outcome: 'Suspect detained' })).toBe('confirmed')
  })
  test('a checked camera picture is enough', () => expect(level({ source: 'camera' })).toBe('confirmed'))
})

describe('watches', () => {
  const [abuja, lokoja, benin] = [{ lat: 9.06, lng: 7.49 }, { lat: 7.8, lng: 6.74 }, { lat: 6.33, lng: 5.62 }]
  test('measures to the nearest part of the leg, and not past its ends', () => {
    expect(kmToLine({ lat: 0, lng: 0.5 }, { lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(0, 5)
    expect(kmToLine({ lat: 0.1, lng: 0.5 }, { lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(11.12, 1)
    expect(kmToLine({ lat: 0, lng: 1.1 }, { lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(11.12, 1)
  })
  test('the same point twice is not a crash', () => expect(legOf(abuja, [abuja, abuja], 5)).toBe(0))
  test('puts a place on its closest leg only', () => {
    expect(legOf({ lat: 8.4, lng: 7.1 }, [abuja, lokoja, benin], 10)).toBe(0)
    expect(legOf({ lat: 7.0, lng: 6.15 }, [abuja, lokoja, benin], 10)).toBe(1)
    expect(legOf({ lat: 12, lng: 8.5 }, [abuja, lokoja, benin], 10)).toBeNull()
    expect(routeKm([abuja, lokoja])).toBeCloseTo(162.6, 1)
  })
  test('follows the area and the type', () => {
    const w = { kinds: [], state: 'FC', lga: null, points: null, km: null }
    const i = { kind: 'robbery' as const, state: 'FC', lga: 'Kuje', lat: 8.88, lng: 7.23, guessed: false }
    expect(inWatch(i, w)).toBe(true)
    expect(inWatch(i, { ...w, lga: 'Bwari' })).toBe(false)
    expect(inWatch(i, { ...w, kinds: ['road'] })).toBe(false)
    expect(inWatch(i, { ...w, state: null, points: [{ lat: 8.9, lng: 7.2 }], km: 5 })).toBe(true)
    expect(inWatch({ ...i, guessed: true }, { ...w, state: null, points: [{ lat: 8.9, lng: 7.2 }], km: 5 })).toBe(false)
    expect(inWatch({ ...i, guessed: true }, w)).toBe(true)
    expect(inWatch({ ...i, lat: null, lng: null }, { ...w, state: null, points: [abuja], km: 50 })).toBe(false)
  })
})

describe('questions', () => {
  const states = [{ code: 'ZA', name: 'Zamfara' }, { code: 'NI', name: 'Niger' }, { code: 'FC', name: 'FCT' }, { code: 'KD', name: 'Kaduna' }]
  const lgas = (code: string) => ({ ZA: ['Maru', 'Gusau'], KD: ['Kaduna North', 'Kagarko'] })[code] ?? []
  const ask = (q: string) => readQuestion(q, states, lgas, '2026-11-30', ['Fulani', 'IPOB'])
  test('finds the place, the type and the dates', () => {
    expect(ask('attacks on villages in Maru, Zamfara since 2023')).toEqual({ state: 'ZA', lga: 'Maru', kind: 'civilians', from: '2023-01-01' })
    expect(ask('Boko Haram in Niger in March 2024')).toEqual({ state: 'NI', group: 'Boko Haram', from: '2024-03-01', to: '2024-03-31' })
    expect(ask('What did IPOB do last year?')).toEqual({ group: 'IPOB', from: '2025-01-01', to: '2025-12-31' })
  })
  test('Nigeria is not Niger, and Abuja is the FCT', () => {
    expect(ask('deaths in Nigeria')).toEqual({})
    expect(ask('deaths in Abuja')).toEqual({ state: 'FC' })
  })
  test('says when it holds no count of what you asked for', () => expect(ask('kidnappings in Kaduna')).toEqual({ state: 'KD', missing: 'kidnappings' }))
  test('counts back from the last day of the record', () => {
    const d = (q: string) => dates(q, '2026-11-30')
    expect(d('last 30 days')).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(d('past 2 weeks')).toEqual({ from: '2026-11-17', to: '2026-11-30' })
    expect(d('last 12 months')).toEqual({ from: '2025-12-01', to: '2026-11-30' })
    expect(d('2023 to 2020')).toEqual({ from: '2020-01-01', to: '2023-12-31' })
    expect(d('february 2024')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
    expect(d('before 2015')).toEqual({ to: '2014-12-31' })
    expect(d('in may there were attacks')).toEqual({})
  })
})

describe('files for other programs', () => {
  test('a cell can’t turn into a formula or break the row', () => {
    expect(toCsv([{ a: '=1+1', b: 'x, "y"\nz', c: -5, d: null }])).toBe('a,b,c,d\r\n\'=1+1,"x, ""y""\nz",-5,\r\n')
  })
  test('map data puts longitude first and leaves out unknown places', () => {
    const { features } = toGeoJson([{ id: 1, lat: 9, lng: 7 }, { id: 2, lat: null, lng: null }])
    expect(features).toEqual([{ type: 'Feature', geometry: { type: 'Point', coordinates: [7, 9] }, properties: { id: 1 } }])
  })
})

test('an unknown attacker is never given a name', () => {
  expect(eventText({ kind: 'civilians', sideA: 'XXX475', sideB: 'Civilians' })).toBe('Attack on civilians, attackers not identified')
  expect(eventText({ kind: 'groups', sideA: 'XXX475', sideB: 'XXX475' })).toBe('Violence, groups not identified')
  expect(eventText({ kind: 'state', sideA: 'Government of Nigeria', sideB: 'JAS' })).toBe('Government forces against Boko Haram')
})
