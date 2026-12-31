/** Brings an older database up to date, one file at a time. If any line of a file fails, that file changes nothing. */
import { readFileSync } from 'node:fs'
import postgres from 'postgres'

const sql = postgres(process.env.DATABASE_URL!)
// Each file, and something that only exists once it has run.
const steps = [['002_command.sql', 'units'], ['003_reports.sql', 'practice_feed'], ['004_record.sql', 'watches'], ['005_cover.sql', 'cover'], ['006_guard.sql', 'places'], ['007_drones.sql', 'flights'], ['008_operations.sql', 'operation_agencies']] as const
let changed = false
for (const [file, made] of steps) {
  const [{ done }] = await sql`SELECT to_regclass(${made}) IS NOT NULL AS done`
  if (done) continue
  await sql.begin((tx) => tx.unsafe(readFileSync(new URL(`../../db/${file}`, import.meta.url), 'utf8')))
  console.log(`Applied ${file}.`)
  changed = true
}
if (!changed) console.log('Already up to date.')
await sql.end()
