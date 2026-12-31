import 'server-only'
import { sql } from './db'
import { spotIn } from './geo'
import { log } from './incidents'
import { lgaShapes, STATES } from './places'
import { saveTip } from './reports'
import type { Agency, Kind, TipKind } from './types'

/** Invented incidents and public reports that keep arriving, so a trainee has something to work on. */
const EVERY = 5 // seconds. Two open tabs can't make it go faster.
const MOST_OPEN = 12
const MOST_REPORTS = 5

const KINDS: Kind[] = ['robbery', 'robbery', 'road', 'road', 'kidnapping', 'banditry', 'farm', 'gang', 'intrusion']
const AGENCIES: Agency[] = ['Police', 'Police', 'Civil Defence', 'Community Watch', 'Emergency']
const REPORTS: [TipKind, string][] = [
  ['road', 'Two trucks are blocking the road near the junction'],
  ['farm', 'Cattle are in the farmland and people are gathering'],
  ['robbery', 'Men are stopping cars by the market'],
  ['banditry', 'Armed men on motorbikes near the village'],
  ['gang', 'A group is threatening shop owners on our street'],
]
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

export async function startFeed(userId: number) {
  await sql.begin((tx) => log(tx, userId, 'started the practice feed'))
}

/** Adds one invented thing. Returns false if one was added a moment ago. */
export async function feedOnce(): Promise<boolean> {
  const state = pick(STATES())
  const area = pick(lgaShapes(state.code))
  const added = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(3040)` // one at a time, however many tabs are open
    const [{ wait, reports }] = await tx<{ wait: boolean; reports: number }[]>`
      SELECT coalesce(greatest((SELECT max(created_at) FROM incidents WHERE feed), (SELECT max(created_at) FROM tips WHERE feed))
                      > now() - make_interval(secs => ${EVERY}), false) AS wait,
             (SELECT count(*)::int FROM tips WHERE feed AND status = 'new') AS reports`
    if (wait) return 'nothing'
    if (reports < MOST_REPORTS && Math.random() < 0.3) return 'report'
    const kind = pick(KINDS)
    const at = spotIn(area.geometry, Math.random)
    await tx`
      INSERT INTO incidents (reference, source, kind, priority, agency, summary, practice, feed, state, lga, lat, lng)
      VALUES ('PRF-' || lpad(nextval('practice_feed')::text, 4, '0'), 'patrol', ${kind},
              ${kind === 'kidnapping' || kind === 'banditry' ? 'high' : pick(['low', 'medium', 'medium'])}, ${pick(AGENCIES)},
              'Invented by the practice feed.', true, true, ${state.code}, ${area.name}, ${at.lat}, ${at.lng})`
    // Nobody has touched the oldest ones, so they make room.
    await tx`
      UPDATE incidents SET archived_at = now() WHERE id IN (
        SELECT id FROM incidents WHERE feed AND status = 'sent' AND archived_at IS NULL ORDER BY id DESC OFFSET ${MOST_OPEN})`
    return 'incident'
  })
  if (added === 'report') {
    const [kind, body] = pick(REPORTS)
    await saveTip({ channel: pick(['web', 'phone', 'sms', 'whatsapp'] as const), kind, body, state: state.code, lga: area.name, practice: true, feed: true })
  }
  return added !== 'nothing'
}
