import { describe, expect, test } from 'vitest'
import { calledBy, lasted, nightStart } from './cover-rules'

test('nobody is called early, and the commissioner never before the commander', () => {
  const s = { commanderAfter: 60, commissionerAfter: 120 }
  expect(calledBy(59.9, s)).toEqual([])
  expect(calledBy(60, s)).toEqual(['commander'])
  expect(calledBy(120, s)).toEqual(['commander', 'commissioner'])
  expect(calledBy(9000, s)).toEqual(['commander', 'commissioner']) // the server was off: both, not neither
})

describe('when the night began, in Nigerian time', () => {
  const night = (utc: string, from: string | null = '22:00', to: string | null = '06:00') => nightStart(new Date(utc), from, to)?.toISOString() ?? null
  test('runs past midnight', () => {
    expect(night('2026-12-28T20:59:00Z')).toBeNull() // 21:59 in Nigeria
    expect(night('2026-12-28T21:00:00Z')).toBe('2026-12-28T21:00:00.000Z')
    expect(night('2026-12-29T02:00:00Z')).toBe('2026-12-28T21:00:00.000Z')
    expect(night('2026-12-29T04:59:00Z')).toBe('2026-12-28T21:00:00.000Z')
    expect(night('2026-12-29T05:00:00Z')).toBeNull()
  })
  test('works at the hour when Nigeria and UTC are on different days', () => expect(night('2026-12-28T23:30:00Z')).toBe('2026-12-28T21:00:00.000Z'))
  test('works inside one day', () => {
    expect(night('2026-12-28T10:00:00Z', '09:00', '17:00')).toBe('2026-12-28T08:00:00.000Z')
    expect(night('2026-12-28T17:00:00Z', '09:00', '17:00')).toBeNull()
  })
  test('is off when no hours are set', () => expect(night('2026-12-28T23:30:00Z', null, null)).toBeNull())
})

test('says how long it took in plain words', () => {
  expect(lasted(12.4)).toBe('12 seconds')
  expect(lasted(95)).toBe('1 min 35 s')
  expect(lasted(7260)).toBe('2 h 1 min')
})
