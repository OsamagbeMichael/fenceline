/**
 * Looks after the public demo's database. DATABASE_URL must be the owner's.
 * On a server with Docker (online/compose.yml):
 *   setup    fills a new database, and keeps a clean copy with nothing a visitor did
 *   reset    replaces the live database with the clean copy
 *   nightly  does that every day at 03:00 UTC
 * On a hosted database, such as Neon (.github/workflows/demo-database.yml):
 *   fresh    erases every table and builds the database again, both the first time and each night
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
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

function passwords() {
  const both = [process.env.WEB_PASSWORD!, process.env.DETECTOR_PASSWORD!]
  if (!both.every((p) => /^[0-9a-f]{64}$/.test(p))) throw new Error('WEB_PASSWORD and DETECTOR_PASSWORD must each come from: openssl rand -hex 32')
  return both
}

/** The website reads and writes rows. It can't change tables, and it can only add to the log. */
function logins() {
  const [web, detector] = passwords()
  return `
    ALTER ROLE detector PASSWORD '${detector}';
    DO $$ BEGIN CREATE ROLE web LOGIN PASSWORD '${web}'; EXCEPTION WHEN duplicate_object THEN ALTER ROLE web PASSWORD '${web}'; END $$;
    GRANT USAGE ON SCHEMA public TO web, detector;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO web;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO web;
    REVOKE UPDATE, DELETE ON audit_log FROM web;
    REVOKE INSERT, UPDATE, DELETE ON events FROM web`
}

/** No empty database to copy from here, so the tables are made again from db/*.sql, all or nothing. */
async function fresh() {
  const [, detector] = passwords()
  const folder = new URL('../../db/', import.meta.url)
  const files = readdirSync(folder).filter((f) => f.endsWith('.sql')).sort()
  const sql = postgres(live, { max: 1, onnotice: () => {} })
  await sql.begin(async (tx) => {
    // A host may refuse the practice password written in 001, so the role is made first with the real one.
    await tx.unsafe(`DO $$ BEGIN CREATE ROLE detector LOGIN PASSWORD '${detector}'; EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    await tx.unsafe('DROP SCHEMA public CASCADE; CREATE SCHEMA public')
    for (const file of files) await tx.unsafe(readFileSync(new URL(file, folder), 'utf8').replace(/^CREATE ROLE detector .*$/m, ''))
    await tx.unsafe(logins())
  })
  await sql.end()
  run('./history.ts')
  run('./seed.ts')
  console.log(`Built fresh at ${new Date().toISOString()}.`)
}

async function setup() {
  let ready = false
  await outside(async (sql) => { ready = (await sql`SELECT 1 FROM pg_database WHERE datname = 'clean'`).length > 0 })
  if (ready) return console.log('The database is ready.')

  run('./history.ts')
  const sql = postgres(live, { max: 1, onnotice: () => {} })
  await sql.begin((tx) => tx.unsafe(logins()))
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
else if (process.argv[2] === 'fresh') await fresh()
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
} else throw new Error('Use: online.ts setup, reset, nightly or fresh')
