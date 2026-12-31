import type { TipKind } from './types'

/**
 * The report line for any phone, with no internet (USSD, the same idea as *123#).
 * The phone company sends every answer so far joined by "*", such as "2*Kano*Dala*Men with guns".
 * "CON" keeps the menu open. "END" closes it.
 */
export type PhoneReply = { text: string; report?: { kind: TipKind; state: string; lga: string; body: string } }

const CHOICES: [TipKind, string][] = [
  ['danger', 'I am in danger now'],
  ['kidnapping', 'Kidnapping'],
  ['banditry', 'Bandits or armed men'],
  ['vehicle', 'Suspicious vehicle'],
  ['farm', 'Farm or land conflict'],
  ['other', 'Something else'],
]
const MENU = CHOICES.map(([, label], i) => `${i + 1}. ${label}`).join('\n')

export function phoneMenu(typed: string, states: { code: string; name: string }[]): PhoneReply {
  const answers = typed === '' ? [] : typed.split('*').map((a) => a.trim())

  // A wrong answer stays in the list for good, so read forward to the first one that makes sense.
  let i = 0
  let kind: TipKind | undefined
  while (i < answers.length && !kind) kind = CHOICES[Number(answers[i++]) - 1]?.[0]
  if (!kind) return { text: `CON ${answers.length ? 'Choose 1 to 6.' : 'What do you want to report?'}\n${MENU}` }

  let state: string | undefined
  const before = i
  while (i < answers.length && !state) state = findState(answers[i++], states)
  if (!state) return { text: `CON ${i > before ? 'We don’t know that state. ' : ''}Type your state, such as Kano` }

  const lga = answers[i++]
  if (!lga) return { text: 'CON Type your local government area' }
  const body = answers.slice(i).join(' ')
  if (!body) return { text: 'CON What did you see, and where?' }
  return { text: '', report: { kind, state, lga: lga.slice(0, 60), body: body.slice(0, 1000) } }
}

function findState(answer: string, states: { code: string; name: string }[]): string | undefined {
  const typed = answer.toLowerCase().replace(/ state$/, '')
  if (typed === 'abuja') return 'FC'
  return states.find((s) => s.name.toLowerCase() === typed)?.code
}
