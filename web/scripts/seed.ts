/** Makes the demo accounts from the passwords in .env, and loads invented practice data. Safe to run again. */
import { readFileSync } from 'node:fs'
import postgres from 'postgres'
import { type Shape, spotIn } from '../src/lib/geo.ts'
import { hashPassword } from '../src/lib/password.ts'
import { triage } from '../src/lib/triage.ts'

const sql = postgres(process.env.DATABASE_URL!)

// ---- Units. The practice site is an invented spot at 8.98, 7.20.
const units = [
  ['police-1', 'Police 1', 'Police', 'patrol', 8.992, 7.226], ['police-2', 'Police 2', 'Police', 'patrol', 9.058, 7.489],
  ['police-3', 'Police 3', 'Police', 'patrol', 9.153, 7.322], ['civil-1', 'Civil Defence 1', 'Civil Defence', 'patrol', 9.02, 7.41],
  ['civil-2', 'Civil Defence 2', 'Civil Defence', 'patrol', 8.941, 7.08], ['watch-1', 'Community Watch 1', 'Community Watch', 'patrol', 8.975, 7.38],
  ['ambulance-1', 'Ambulance 1', 'Emergency', 'ambulance', 9.041, 7.45], ['fire-1', 'Fire 1', 'Emergency', 'fire', 9.07, 7.47],
] as const
for (const [id, name, agency, kind, lat, lng] of units)
  await sql`INSERT INTO units (id, name, agency, kind, lat, lng, practice) VALUES (${id}, ${name}, ${agency}, ${kind}, ${lat}, ${lng}, true) ON CONFLICT (id) DO NOTHING`

for (const role of ['commissioner', 'commander', 'operator', 'officer', 'analyst']) {
  const password = process.env[`${role.toUpperCase()}_PASSWORD`]
  if (!password || password.length < 12) throw new Error(`Set ${role.toUpperCase()}_PASSWORD to 12 or more characters in .env`)
  await sql`
    INSERT INTO users (email, name, role, password_hash, unit_id)
    VALUES (${`${role}@fenceline.test`}, ${`Demo ${role}`}, ${role}, ${await hashPassword(password)}, ${role === 'officer' ? 'police-1' : null})
    ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash, unit_id = excluded.unit_id`
}

const [{ count }] = await sql`SELECT count(*)::int FROM incidents WHERE practice AND source = 'patrol'`
if (count === 0) {
  // ---- Eight weeks of invented incidents, the same ones every time (a fixed starting number).
  let n = 20261227
  const random = () => ((n = (n * 48271) % 2147483647) - 1) / 2147483646
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]
  type File = { features: { properties: { code: string; name: string }; geometry: Shape }[] }
  const read = (file: string): File => JSON.parse(readFileSync(new URL(`../public/geo/${file}`, import.meta.url), 'utf8'))
  const states = read('states.json').features.map((f) => f.properties)

  const kinds = ['robbery', 'robbery', 'robbery', 'road', 'road', 'kidnapping', 'banditry', 'farm', 'gang', 'intrusion', 'intrusion'] as const
  const hours = [0, 1, 2, 3, 7, 12, 16, 18, 19, 20, 20, 21, 21, 22, 22, 23] // busier after dark
  const agencies = ['Police', 'Police', 'Civil Defence', 'Community Watch', 'Emergency']
  const TOTAL = 260
  const OPEN = 14
  const rows = Array.from({ length: TOTAL }, (_, i) => {
    const state = random() < 0.22 ? states.find((s) => s.code === 'FC')! : pick(states)
    const lga = pick(read(`lga/${state.code}.json`).features)
    const open = i >= TOTAL - OPEN
    const at = new Date(Date.now() - (open ? random() * 5 * 3600e3 : (1 + Math.floor(random() * 56)) * 86400e3))
    if (!open) at.setHours(pick(hours), Math.floor(random() * 60))
    const kind = pick(kinds)
    return {
      reference: `PRA-${String(i + 1).padStart(4, '0')}`, source: 'patrol', kind, agency: pick(agencies), ...spotIn(lga.geometry, random),
      priority: kind === 'kidnapping' || kind === 'banditry' ? 'high' : pick(['low', 'medium', 'medium']),
      summary: 'Invented for practice.', state: state.code, lga: lga.properties.name, practice: true, created_at: at,
      status: open ? pick(['sent', 'sent', 'acknowledged']) : 'closed',
      outcome: open ? null : pick(['Resolved on site', 'Handed to police', 'Nobody found', 'False report']),
    }
  })
  await sql`INSERT INTO incidents ${sql(rows)}`

  const inAWeek = new Date(Date.now() + 30 * 86400e3)
  await sql`INSERT INTO vehicles ${sql([
    { plate: 'PRACTICE-01', description: 'Grey saloon', reason: 'Practice: seen leaving a kidnapping', expires_at: inAWeek, practice: true },
    { plate: 'PRACTICE-02', description: 'White pickup', reason: 'Practice: highway robbery', expires_at: inAWeek, practice: true },
    { plate: 'PRACTICE-03', description: 'Blue bus', reason: 'Practice: reported stolen', expires_at: inAWeek, practice: true },
  ])}`
  const operations: [string, string, string, string, string[]][] = [
    ['Safe Road', 'Abuja to Keffi road', 'Keep the road open and escort buses after dark', 'Standby', ['Police', 'Civil Defence', 'Emergency']],
    ['Farm Watch', 'Kwali and Abaji', 'Stop farm attacks during the harvest', 'Active', ['Community Watch', 'Civil Defence', 'Police']],
    ['Market Patrol', 'Gwagwalada', 'Keep people safe on market days', 'Planned', ['Police', 'Community Watch']],
  ]
  for (const [name, area, goal, status, agencies] of operations) {
    const [{ id }] = await sql`INSERT INTO operations ${sql({ name, area, goal, status, lead: agencies[0], practice: true })} RETURNING id`
    const yes = status === 'Planned' ? {} : { agreed_by: 'Practice officer', agreed_at: new Date() }
    await sql`INSERT INTO operation_agencies ${sql(agencies.map((agency) => ({ operation_id: id, agency, ...yes })))}`
  }
  for (const [i, [channel, kind, state, lga, body]] of ([
    ['phone', 'kidnapping', 'FC', 'Kwali', 'Armed men stopped a car near the farm road, two motorbikes'],
    ['web', 'farm', 'NA', 'Awe', 'Cattle entered farmland and people are gathering at the village'],
    ['phone', 'road', 'NA', 'Keffi', 'Men are blocking the road after the junction'],
  ] as const).entries()) {
    const { score, reasons } = triage(kind, body, 0)
    await sql`INSERT INTO tips (code, channel, kind, state, lga, body, score, reasons, practice)
              VALUES (${String(10000001 + i)}, ${channel}, ${kind}, ${state}, ${lga}, ${body}, ${score}, ${sql.json(reasons)}, true)`
  }
  console.log(`Loaded ${TOTAL} invented practice incidents, 3 vehicles, 3 operations and 3 public reports.`)
}
await sql.end()
console.log('Demo accounts ready: commissioner@, commander@, operator@, officer@ and analyst@fenceline.test')
