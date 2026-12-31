import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { flush, openOutbox, type Tap, withTaps } from './outbox'
import { outlook } from './outlook'
import { STATE_NAMES } from './state-names'
import type { Incident } from './types'

const tap = (key: string, to: Tap['to']): Tap => ({ key, id: 1, to, doneAt: '2026-12-27T10:00:00Z' })

test('the phone shows what was tapped, even before it is sent', () => {
  const incident = { id: 1, status: 'dispatched' } as Incident
  expect(withTaps(incident, [tap('a', 'arrived')]).status).toBe('arrived')
  expect(withTaps(incident, [tap('a', 'arrived'), { ...tap('b', 'closed'), outcome: 'Nobody found' }])).toMatchObject({ status: 'closed', outcome: 'Nobody found' })
  expect(withTaps(incident, [tap('b', 'closed')]).status).toBe('dispatched') // can't close before arriving
})

test('taps are sent in order and kept when the signal drops', async () => {
  const sent: string[] = []
  const { settled } = await flush([tap('a', 'arrived'), tap('b', 'closed')], async (t) => {
    if (sent.length) return 'no signal'
    sent.push(t.key)
    return 'done'
  })
  expect(sent).toEqual(['a'])
  expect(settled.map((t) => t.key)).toEqual(['a'])
})

test('a refused tap does not block the ones behind it', async () => {
  const result = await flush([tap('a', 'arrived'), tap('b', 'closed')], async (t) => (t.key === 'a' ? 'refused' : 'done'))
  expect(result.settled).toHaveLength(2)
  expect(result.refused).toHaveLength(1)
})

test('the outlook is the average of the same weekday', () => {
  const daily = Array(28).fill(0)
  for (const week of [0, 7, 14, 21]) daily[week + 2] = 4 // always 4 on one weekday
  daily[3] = 4 // once on another
  expect(outlook(daily)).toEqual([0, 0, 4, 1, 0, 0, 0])
})

test('every state on the map has the same name in the lists', () => {
  const { features } = JSON.parse(readFileSync('public/geo/states.json', 'utf8'))
  const onMap = Object.fromEntries(features.map((f: { properties: { code: string; name: string } }) => [f.properties.code, f.properties.name]))
  expect(STATE_NAMES).toEqual(onMap)
})

test('two open tabs never wipe each other’s taps', () => {
  const kept = new Map<string, string>()
  const phone = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
  const [one, two] = [openOutbox(phone, 'taps'), openOutbox(phone, 'taps')]
  one.add(tap('a', 'arrived'))
  two.remove([]) // the other tab had nothing to send
  two.add(tap('b', 'closed'))
  one.remove([tap('a', 'arrived')])
  expect(two.read().map((t) => t.key)).toEqual(['b'])
})

test('taps are kept in memory when the phone’s storage is full', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('full') } }
  const outbox = openOutbox(full, 'taps')
  outbox.add(tap('a', 'arrived'))
  expect(outbox.read()).toHaveLength(1)
  outbox.remove([tap('a', 'arrived')])
  expect(outbox.read()).toEqual([])
})
