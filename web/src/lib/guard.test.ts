import { describe, expect, test } from 'vitest'
import { checkStop, inside, patrolText, postTrouble, without } from './guard-rules'

const S = 1000
describe('is the guard all right?', () => {
  const at = (over: object) => postTrouble({ now: 1000 * S, since: 0, seenAt: 999 * S, movedAt: 990 * S, stillAfter: 60, awayAfter: 120, ...over })
  test('moving is fine', () => expect(at({})).toBeNull())
  test('there but not moving is asleep', () => expect(at({ movedAt: 940 * S })).toBe('still'))
  test('answering starts the count again', () => expect(at({ movedAt: 100 * S, since: 980 * S })).toBeNull())
  test('an empty post waits longer', () => {
    expect(at({ seenAt: 900 * S })).toBeNull()
    expect(at({ seenAt: 880 * S })).toBe('away')
  })
  test('never seen at all counts from the start of the shift', () => {
    expect(at({ seenAt: null, movedAt: null, since: 900 * S })).toBeNull()
    expect(at({ seenAt: null, movedAt: null, since: 800 * S })).toBe('away')
  })
})

describe('was the stop visited?', () => {
  const window = { from: 0, to: 600 * S }
  const all = [window]
  test('long enough, too quick, not at all', () => {
    expect(checkStop(window, [{ from: 10 * S, to: 40 * S }], all, 30)).toBe('done')
    expect(checkStop(window, [{ from: 10 * S, to: 20 * S }], all, 30)).toBe('quick')
    expect(checkStop(window, [], all, 30)).toBe('skipped')
  })
  test('two quick visits don’t add up to one proper one', () =>
    expect(checkStop(window, [{ from: 0, to: 20 * S }, { from: 90 * S, to: 110 * S }], all, 30)).toBe('quick'))
  test('a blind camera never blames the guard', () => {
    expect(checkStop(window, [], [{ from: 0, to: 300 * S }], 30)).toBe('unseen')
    expect(checkStop(window, [], [], 30)).toBe('unseen')
  })
  test('a visit in the last round doesn’t count for this one', () =>
    expect(checkStop(window, [{ from: -60 * S, to: 5 * S }], all, 30)).toBe('quick'))
})

test('breaks are cut out of the time at the post', () => {
  const work = without({ from: 0, to: 100 }, [{ from: 20, to: 30 }, { from: 90, to: 120 }])
  expect(work).toEqual([{ from: 0, to: 20 }, { from: 30, to: 90 }])
  expect(inside([{ from: 10, to: 40 }], work)).toBe(20)
})

test('says what went wrong on the patrol', () => expect(patrolText([
  { name: 'Gate', result: 'skipped' }, { name: 'Yard', result: 'done' }, { name: 'Roof', result: 'skipped' }, { name: 'Bay', result: 'quick' },
])).toBe('Nobody came to: Gate, Roof. Too quick at: Bay.'))
