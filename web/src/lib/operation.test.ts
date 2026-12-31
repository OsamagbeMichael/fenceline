import { describe, expect, test } from 'vitest'
import { asksAgain, blocked, type Plan } from './operation-rules'

const yes = { agency: 'Police' as const, agreedBy: 'Inspector Bala' }
const no = (agency: 'Civil Defence' | 'Emergency') => ({ agency, agreedBy: null })

describe('may it move?', () => {
  test('it starts only when every agency has said yes', () => {
    expect(blocked('Standby', 'Active', [yes, no('Emergency')])).toBe('It can start when Emergency agrees.')
    expect(blocked('Standby', 'Active', [yes, no('Civil Defence'), no('Emergency')])).toBe('It can start when Civil Defence and Emergency agree.')
    expect(blocked('Standby', 'Active', [yes])).toBeNull()
  })
  test('units can get ready before everyone agrees', () => expect(blocked('Planned', 'Standby', [yes, no('Emergency')])).toBeNull())
  test('it can’t skip a step or go back', () => {
    expect(blocked('Planned', 'Active', [yes])).toMatch('can’t go')
    expect(blocked('Active', 'Standby', [yes])).toMatch('can’t go')
  })
  test('any open operation can end, once', () => {
    for (const stage of ['Planned', 'Standby', 'Active'] as const) expect(blocked(stage, 'Ended', [no('Emergency')])).toBeNull()
    expect(blocked('Ended', 'Ended', [yes])).toBe('It has already ended.')
  })
})

describe('who has to agree again?', () => {
  const plan: Plan = { name: 'Safe Road', goal: 'Escort buses', area: 'Keffi road', lead: 'Police', agencies: ['Police', 'Emergency'], startsAt: '2027-01-02T18:00:00Z' }
  test('everyone, when the plan itself changes', () => {
    for (const change of [{ goal: 'Search cars' }, { area: 'Lokoja road' }, { lead: 'Emergency' as const }, { startsAt: null }]) expect(asksAgain(plan, { ...plan, ...change })).toBe(true)
  })
  test('nobody, for a new name, another agency, or the same time written another way', () => {
    expect(asksAgain(plan, { ...plan, name: 'Safer Road', agencies: ['Police'], startsAt: '2027-01-02T19:00:00+01:00' })).toBe(false)
  })
})
