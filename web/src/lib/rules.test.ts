import { expect, test } from 'vitest'
import { hashPassword, passwordMatches } from './password'
import { makePass } from './stream-pass'
import type { Point, Status } from './types'
import { canMove } from './workflow'
import { area, zoneProblem } from './zone'

const square: Point[] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.7], [0.2, 0.7]]

test('an incident only moves one step forward', () => {
  const all: Status[] = ['sent', 'acknowledged', 'dispatched', 'arrived', 'closed']
  const allowed = all.flatMap((from) => all.filter((to) => canMove(from, to)).map((to) => `${from}>${to}`))
  expect(allowed).toEqual(['sent>acknowledged', 'acknowledged>dispatched', 'dispatched>arrived', 'arrived>closed'])
})

test('area works whichever way round the corners go', () => {
  expect(area(square)).toBeCloseTo(0.3)
  expect(area([...square].reverse())).toBeCloseTo(0.3)
})

test('zones that make no sense are refused', () => {
  expect(zoneProblem(square)).toBeNull()
  expect(zoneProblem(square.slice(0, 2))).toMatch(/3 to 12/)
  expect(zoneProblem([[0, 0], [1.2, 0], [1, 1]])).toMatch(/inside the picture/)
  expect(zoneProblem([[0, 0], [NaN, 0], [1, 1]])).toMatch(/inside the picture/)
  expect(zoneProblem([[0.5, 0.5], [0.51, 0.5], [0.5, 0.51]])).toMatch(/too small/)
})

test('passwords are salted and checked', async () => {
  const [a, b] = await Promise.all([hashPassword('correct horse'), hashPassword('correct horse')])
  expect(a).not.toBe(b)
  expect(await passwordMatches('correct horse', a)).toBe(true)
  expect(await passwordMatches('wrong horse', a)).toBe(false)
})

test('a stream pass matches what the Python side expects', () => {
  // The same value is checked in detector/tests/test_rules.py.
  expect(makePass('secret', 940_000)).toBe(
    '1000.' + '915a6547f63136914911a498d0a8e18869c29b2ede913579e8125a336d6b7543',
  )
})
