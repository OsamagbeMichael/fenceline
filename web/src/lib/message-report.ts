import type { TipKind } from './types'

/**
 * Reads a report sent as an ordinary message (SMS or WhatsApp). There is no menu, so it looks for words it knows.
 * If the state is missing it asks for it, because without a state nobody knows who should respond.
 */
const WORDS: [TipKind, RegExp][] = [
  ['kidnapping', /\b(kidnap\w*|abduct\w*|hostages?)\b/i],
  ['banditry', /\b(bandits?|gunmen|armed men)\b/i],
  ['robbery', /\b(rob|robbed|robbery|robbers?|stole|stolen|thie(f|ves))\b/i],
  ['farm', /\b(cattle|herders?|farmland|crops?|grazing)\b/i],
  ['gang', /\b(cult|cultists?|gangs?)\b/i],
  ['road', /\b(road ?block|blocking the road|blocked the road|crash|accident)\b/i],
  ['danger', /\b(help|sos|danger)\b/i],
]
type State = { code: string; name: string }
export type MessageReply =
  | { ask: string }
  | { report: { kind: TipKind; state: string; lga: string; body: string } }

const has = (text: string, name: string) =>
  new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(text)
/** The longest name wins, so "Akwa Ibom" isn't beaten by a shorter name inside it. */
const find = (text: string, names: string[]) =>
  names.toSorted((a, b) => b.length - a.length).find((name) => has(text, name))

/** `known` is the state when the sender shared a position, so there is no need to ask. */
export function messageReport(messages: string[], states: State[], lgas: (code: string) => string[], known?: { state: string; lga: string | null }): MessageReply {
  const body = messages.map((m) => m.trim()).filter(Boolean).join('. ').slice(0, 1000)
  if (!body) return { ask: known ? 'We have your position. What is happening?' : 'What is happening, and where? Include your state.' }
  const kind = WORDS.find(([, words]) => words.test(body))?.[0] ?? 'other'
  if (known) return { report: { kind, state: known.state, lga: known.lga ?? '', body } }

  const name = find(body, states.map((s) => s.name))
  const state = states.find((s) => s.name === name)?.code ?? (has(body, 'Abuja') ? 'FC' : undefined)
  if (!state) return { ask: messages.length > 1 ? 'We don’t know that state. Send its name, such as Kano.' : 'Which state is this in?' }
  // Some areas share their state's name (Nasarawa, Kogi). Take the state out once before looking for the area.
  const rest = name ? body.replace(new RegExp(name, 'i'), ' ') : body
  return { report: { kind, state, lga: find(rest, lgas(state)) ?? '', body } }
}
