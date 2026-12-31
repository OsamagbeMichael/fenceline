/**
 * Looks after the public demo's database. Only online/compose.yml runs it.
 *   setup    fills a new database, and keeps a clean copy with nothing a visitor did
 *   nightly  every day at 03:00 UTC, replaces the live database with the clean copy
 */
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import postgres from 'postgres'

// This deletes a whole database. On your own computer ONLINE is not set, so it stops here.
if (process.env.ONLINE !== 'true') throw new Error('This only runs on the online demo.')

const HOUR = 3
const live = process.env.DATABASE_URL!
const run = (script: string) => execFileSync('node', [new URL(script, import.meta.url).pathname], { stdio: 'inherit' })

/** A database can't be copied or deleted from the inside, so this connects to the empty one next door. */
async function outside(work: (sql: postgres.Sql) => Promise<void>) {
  const address = new URL(live)
  address.pathname = '/postgres'
  const sql = postgres(address.href, { max: 1, onnotice: () => {} })
  try { await work(sql) } finally { await sql.end() }
}

async function setup() {
  let ready = false
  await outside(async (sql) => { ready = (await sql`SELECT 1 FROM pg_database WHERE datname = 'clean'`).length > 0 })
  if (ready) return console.log('The database is ready.')

  run('./history.ts')
  const [web, detector] = [process.env.WEB_PASSWORD!, process.env.DETECTOR_PASSWORD!]
  if (![web, detector].every((p) => /^[0-9a-f]{64}$/.test(p))) throw new Error('Make the passwords with online/make-env.sh.')
  const sql = postgres(live, { max: 1, onnotice: () => {} })
  // The website reads and writes rows. It can't change tables, and it can only add to the log.
  await sql.begin((tx) => tx.unsafe(`
    ALTER ROLE detector PASSWORD '${detector}';
    DROP ROLE IF EXISTS web;
    CREATE ROLE web LOGIN PASSWORD '${web}';
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO web;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO web;
    REVOKE UPDATE, DELETE ON audit_log FROM web;
    REVOKE INSERT, UPDATE, DELETE ON events FROM web`))
  await sql.end()
  await outside(async (sql) => { await sql`CREATE DATABASE clean TEMPLATE fenceline` })
  run('./seed.ts')
}

async function reset() {
  await outside(async (sql) => {
    await sql`DROP DATABASE IF EXISTS fenceline WITH (FORCE)`
    await sql`CREATE DATABASE fenceline TEMPLATE clean`
  })
  run('./seed.ts') // after the copy, so the invented incidents are dated from today
  console.log(`Reset at ${new Date().toISOString()}.`)
}

if (process.argv[2] === 'setup') await setup()
else if (process.argv[2] === 'reset') await reset()
else if (process.argv[2] === 'nightly') {
  while (true) {
    const next = new Date()
    next.setUTCHours(HOUR, 0, 0, 0)
    if (next.getTime() <= Date.now()) next.setUTCDate(next.getUTCDate() + 1)
    await wait(next.getTime() - Date.now())
    // Try again until it works: stopping halfway would leave the site without a database.
    while (true) {
      try { await reset(); break } catch (e) { console.error('Reset failed, trying again in a minute:', (e as Error).message); await wait(60_000) }
    }
  }
} else throw new Error('Use: online.ts setup, reset or nightly')
