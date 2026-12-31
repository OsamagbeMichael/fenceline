import { describe, expect, test } from 'vitest'
import { briefing } from './briefing'
import { crossing, inShape, km, nearest, spotIn, type LatLng, type Shape } from './geo'
import { messageReport } from './message-report'
import { areaOutlook } from './outlook'
import { can, ROLES } from './permissions'
import { phoneMenu } from './phone-menu'
import { stepTimes } from './timeline'
import { triage } from './triage'

const square: Shape = {
  type: 'Polygon',
  coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]],
}

describe('maps', () => {
  test('Abuja to Lagos is about 520 km', () => {
    expect(km({ lat: 9.0765, lng: 7.3986 }, { lat: 6.5244, lng: 3.3792 })).toBeGreaterThan(500)
    expect(km({ lat: 9.0765, lng: 7.3986 }, { lat: 6.5244, lng: 3.3792 })).toBeLessThan(540)
  })
  test('a hole in a shape is outside it', () => {
    expect(inShape({ lat: 2, lng: 2 }, square)).toBe(true)
    expect(inShape({ lat: 5, lng: 5 }, square)).toBe(false)
    expect(inShape({ lat: 5, lng: 12 }, square)).toBe(false)
  })
  test('the nearest unit must be free', () => {
    const units = [
      { id: 'near', lat: 0, lng: 0.1, incident: 'INC-1' },
      { id: 'far', lat: 0, lng: 2, incident: null },
    ]
    expect(nearest(units, { lat: 0, lng: 0 })?.id).toBe('far')
    expect(nearest([units[0]], { lat: 0, lng: 0 })).toBeNull()
  })
  test('a random spot always lands inside, never in a hole', () => {
    let n = 1
    const random = () => ((n = (n * 48271) % 2147483647) - 1) / 2147483646
    for (let i = 0; i < 200; i++) expect(inShape(spotIn(square, random), square)).toBe(true)
  })
  test('a vehicle heading east is expected in the eastern state', () => {
    const stateAt = ({ lng }: LatLng) => (lng < 1 ? 'WE' : 'EA')
    expect(crossing({ lat: 0, lng: 0.7 }, { lat: 0, lng: 0.8 }, stateAt)).toMatchObject({ from: 'WE', to: 'EA' })
    expect(crossing({ lat: 0, lng: 0.8 }, { lat: 0, lng: 0.7 }, stateAt)).toBeNull() // heading away
    expect(crossing({ lat: 0, lng: 0.8 }, { lat: 0, lng: 0.8 }, stateAt)).toBeNull() // parked
  })
})

describe('public reports', () => {
  const states = [{ code: 'KN', name: 'Kano' }, { code: 'FC', name: 'FCT' }]
  test('danger scores higher than a road report, and every point is explained', () => {
    const danger = triage('danger', 'Men with guns near the school road', 1)
    expect(danger.score).toBeGreaterThan(triage('road', 'Pothole', 0).score)
    expect(danger.score).toBe(100)
    expect(danger.reasons).toHaveLength(4)
  })
  test('"gunpowder" and "begun" are not guns', () => {
    expect(triage('other', 'The work has begun', 0).reasons).toHaveLength(1)
  })
  test('the phone menu asks one thing at a time, then files the report', () => {
    expect(phoneMenu('', states).text).toContain('CON')
    expect(phoneMenu('2', states).text).toContain('state')
    expect(phoneMenu('2*Kano', states).text).toContain('local government')
    expect(phoneMenu('2*kano state*Dala*Two men*by the gate', states).report).toEqual({
      kind: 'kidnapping', state: 'KN', lga: 'Dala', body: 'Two men by the gate',
    })
  })
  test('a wrong answer on the phone gets another try', () => {
    expect(phoneMenu('9', states).text).toContain('Choose 1 to 6')
    expect(phoneMenu('9*2*Kanoo', states).text).toContain('don’t know that state')
    expect(phoneMenu('9*2*Kanoo*Abuja*Bwari*Noise', states).report?.state).toBe('FC')
  })
})

describe('command', () => {
  test('officers and analysts can never watch cameras or send units', () => {
    for (const role of ['officer', 'analyst'] as const) {
      expect(can(role, 'watch')).toBe(false)
      expect(can(role, 'dispatch')).toBe(false)
    }
    expect(ROLES.filter((r) => can(r, 'dispatch'))).toEqual(['commissioner', 'commander'])
  })
  test('the briefing picks the most serious waiting incident', () => {
    const base = { state: 'KN', createdAt: '2026-01-01T10:00:00Z', status: 'sent' as const }
    const { text, next } = briefing({
      incidents: [
        { ...base, id: 1, reference: 'INC-1', priority: 'low' },
        { ...base, id: 2, reference: 'INC-2', priority: 'high', state: 'FC' },
        { ...base, id: 3, reference: 'INC-3', priority: 'high', status: 'closed' },
      ],
      alerts: 1, tips: 0, freeUnits: 0,
    })
    expect(text).toBe('2 open incidents across 2 states, 1 high priority. No units free. 1 camera alert to check.')
    expect(next?.href).toBe('/command?incident=2')
  })
  test('step times count from the moment the camera saw the person', () => {
    const log = [{ id: 1, name: '', action: 'dispatched', detail: null, at: '2026-01-01T10:01:30Z' }]
    expect(stepTimes({ seenAt: '2026-01-01T10:00:00Z', createdAt: '2026-01-01T10:00:20Z' }, log)).toEqual([0, 20, null, 90, null, null])
  })
})

describe('reports by message', () => {
  const states = [{ code: 'KN', name: 'Kano' }, { code: 'NA', name: 'Nasarawa' }, { code: 'NI', name: 'Niger' }, { code: 'FC', name: 'FCT' }]
  const lgas = (code: string) => ({ KN: ['Dala'], NA: ['Nasarawa', 'Nasarawa Egon', 'Keffi'], NI: ['Bida'], FC: ['Bwari'] })[code] ?? []
  const read = (...messages: string[]) => messageReport(messages, states, lgas)

  test('finds what, which state and which area in one message', () => {
    expect(read('Armed men near the farm road in dala, kano')).toEqual({
      report: { kind: 'banditry', state: 'KN', lga: 'Dala', body: 'Armed men near the farm road in dala, kano' },
    })
  })
  test('asks for the state, then files both messages as one report', () => {
    expect(read('They kidnapped my neighbour')).toEqual({ ask: 'Which state is this in?' })
    expect(read('They kidnapped my neighbour', 'Abuja, Bwari')).toMatchObject({ report: { kind: 'kidnapping', state: 'FC', lga: 'Bwari' } })
    expect(read('Help', 'Somewhere')).toHaveProperty('ask')
  })
  test('"Nigeria" is not Niger, and a state name alone is not an area', () => {
    expect(read('Robbery here in Nigeria')).toHaveProperty('ask')
    expect(read('Cattle in farmland, Nasarawa')).toMatchObject({ report: { state: 'NA', lga: '' } })
    expect(read('Cattle in farmland, Nasarawa Egon, Nasarawa')).toMatchObject({ report: { state: 'NA' } })
  })
  test('a shared position means no question about the state', () => {
    const here = { state: 'FC', lga: 'Bwari' }
    expect(messageReport([], states, lgas, here)).toHaveProperty('ask')
    expect(messageReport(['SOS'], states, lgas, here)).toMatchObject({ report: { kind: 'danger', state: 'FC', lga: 'Bwari' } })
  })
})

describe('planning for an area', () => {
  test('keeps the area’s own weekly total', () => {
    const days = areaOutlook(8, [1, 1, 1, 1, 1, 1, 4])!
    expect(days.reduce((a, b) => a + b, 0)).toBeCloseTo(2)
    expect(days[6]).toBeCloseTo(0.8)
  })
  test('says nothing when there is too little to go on', () => {
    expect(areaOutlook(3, [1, 1, 1, 1, 1, 1, 1])).toBeNull()
    expect(areaOutlook(9, [0, 0, 0, 0, 0, 0, 0])).toBeNull()
  })
})
