import type { EventKind } from './history-text'

/**
 * Turns a typed question into the filters on the History page. It looks for words it knows, and the page shows
 * what it found, so a wrong guess is easy to see and change. Nothing is written by an AI, so nothing can be made up.
 */
export type Asked = { kind?: EventKind; group?: string; state?: string; lga?: string; from?: string; to?: string }
type State = { code: string; name: string }

const has = (text: string, name: string) =>
  new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(text)
const longest = (text: string, names: string[]) => names.toSorted((a, b) => b.length - a.length).find((n) => has(text, n))

const KINDS: [EventKind, RegExp][] = [
  ['groups', /\b(communal|between groups|herders?|farmers?|cult\w*|clash(es)?)\b/i],
  ['state', /\b(army|soldiers?|troops|military|police|government|battles?)\b/i],
  ['civilians', /\b(civilians?|villagers?|villages?|massacres?)\b/i],
]
const GROUPS: [string, RegExp][] = [
  ['Boko Haram', /\b(boko haram|jas)\b/i],
  ['Islamic State', /\b(iswap|iswa|islamic state)\b/i],
]
// Things people will ask for that this record doesn't hold. Better to say so than to show the wrong number.
const MISSING: [string, RegExp][] = [
  ['kidnappings', /\b(kidnap\w*|abduct\w*|hostages?|ransom)\b/i],
  ['robberies', /\b(robber(y|ies)|robbed|theft|thefts|stolen)\b/i],
  ['accidents', /\b(accidents?|crash(es)?)\b/i],
  ['protests', /\b(protests?|protesters?)\b/i],
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const YEAR = '((?:19|20)\\d\\d)'
const day = (t: number) => new Date(t).toISOString().slice(0, 10)

/** `last` is the newest day in the record. "The last 30 days" is counted back from there, because later days are empty. */
export function dates(text: string, last: string): Pick<Asked, 'from' | 'to'> {
  const q = text.toLowerCase()
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3))
  let m = q.match(new RegExp(`\\b${MONTH} ${YEAR}\\b`))
  if (m) return { from: day(Date.UTC(+m[2], month(m[1]), 1)), to: day(Date.UTC(+m[2], month(m[1]) + 1, 0)) }
  m = q.match(new RegExp(`\\b${YEAR}\\s*(?:to|and|until|-|–)\\s*${YEAR}\\b`))
  if (m) return { from: `${Math.min(+m[1], +m[2])}-01-01`, to: `${Math.max(+m[1], +m[2])}-12-31` }
  m = q.match(new RegExp(`\\b(since|after|before|until)\\s+${YEAR}\\b`))
  if (m) {
    if (m[1] === 'since') return { from: `${m[2]}-01-01` }
    if (m[1] === 'after') return { from: `${+m[2] + 1}-01-01` }
    return { to: m[1] === 'before' ? `${+m[2] - 1}-12-31` : `${m[2]}-12-31` }
  }
  m = q.match(new RegExp(`\\b${YEAR}\\b`))
  if (m) return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` }
  m = q.match(/\b(?:last|past)\s+(\d{1,3})?\s*(day|week|month|year)s?\b/)
  const [y, mo, d] = last.split('-').map(Number)
  if (m) {
    if (m[2] === 'year' && !m[1] && /\blast year\b/.test(q)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }
    const n = Number(m[1] ?? 1)
    const from = m[2] === 'day' ? Date.UTC(y, mo - 1, d - n + 1) : m[2] === 'week' ? Date.UTC(y, mo - 1, d - n * 7 + 1)
      : m[2] === 'month' ? Date.UTC(y, mo - 1 - n, d + 1) : Date.UTC(y - n, mo - 1, d + 1)
    return { from: day(from), to: last }
  }
  if (/\bthis year\b/.test(q)) return { from: `${y}-01-01` }
  return {}
}

export function readQuestion(text: string, states: State[], lgas: (code: string) => string[], last: string, groups: string[] = []): Asked & { missing?: string } {
  const asked: Asked & { missing?: string } = { ...dates(text, last) }
  const name = longest(text, states.map((s) => s.name))
  asked.state = states.find((s) => s.name === name)?.code ?? (has(text, 'Abuja') ? 'FC' : undefined)
  // Some areas share their state's name. Take the state out once before looking for an area.
  if (asked.state) asked.lga = longest(name ? text.replace(new RegExp(name, 'i'), ' ') : text, lgas(asked.state))
  asked.group = GROUPS.find(([, words]) => words.test(text))?.[0] ?? longest(text, groups)
  asked.kind = KINDS.find(([, words]) => words.test(text))?.[0]
  asked.missing = MISSING.find(([, words]) => words.test(text))?.[0]
  return Object.fromEntries(Object.entries(asked).filter(([, v]) => v)) as typeof asked
}
