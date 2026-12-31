import { expect, test } from 'vitest'
import { waitingText } from './waiting-text'

const sent = new Date('2026-01-01T10:00:00Z')
const after = (seconds: number) => waitingText(sent, new Date(sent.getTime() + seconds * 1000))

test('under a minute', () => expect(after(59)).toBe('Waiting under a minute'))
test('minutes round down', () => expect(after(4 * 60 + 50)).toBe('Waiting 4 min'))
test('the last minute before an hour', () => expect(after(59 * 60 + 59)).toBe('Waiting 59 min'))
test('exactly one hour', () => expect(after(60 * 60)).toBe('Waiting 1 h'))
test('hours and minutes', () => expect(after(65 * 60)).toBe('Waiting 1 h 5 min'))
