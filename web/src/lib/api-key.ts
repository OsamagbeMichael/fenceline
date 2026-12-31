import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { sql } from './db'
import { csvResponse, toGeoJson } from './export'
import { log } from './incidents'

/** Keys for other systems. A key can read and nothing else. */
export const A_DAY = 1000
export const MOST_KEYS = 5
const hash = (key: string) => createHash('sha256').update(key).digest('hex')
export type ApiKey = { id: number; name: string; by: string; createdAt: string; expiresAt: string; used: number }

export const listKeys = () => sql<ApiKey[]>`
  SELECT k.id, k.name, u.name AS by, k.created_at AS "createdAt", k.expires_at AS "expiresAt",
         CASE WHEN k.used_on = current_date THEN k.used ELSE 0 END AS used
  FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.revoked_at IS NULL AND k.expires_at > now() ORDER BY k.id DESC`

/** The key itself is returned once and never kept. */
export async function makeKey(name: string, days: number, userId: number): Promise<string | null> {
  const key = `fl_${randomBytes(24).toString('hex')}`
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(3041)`
    const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM api_keys WHERE revoked_at IS NULL AND expires_at > now()`
    if (n >= MOST_KEYS) return null
    await tx`INSERT INTO api_keys (user_id, name, key_hash, expires_at) VALUES (${userId}, ${name}, ${hash(key)}, now() + make_interval(days => ${days}))`
    await log(tx, userId, 'made a key', { detail: name })
    return key
  })
}

export async function revokeKey(id: number, userId: number) {
  await sql.begin(async (tx) => {
    const [key] = await tx<{ name: string }[]>`UPDATE api_keys SET revoked_at = now() WHERE id = ${id} AND revoked_at IS NULL RETURNING name`
    if (key) await log(tx, userId, 'stopped a key', { detail: key.name })
  })
}

/** Thrown when a setting makes no sense. Ignoring it would send back far more than was asked for. */
export class BadSetting extends Error {}
/** The settings that were sent, without the empty ones. Refuses any name it doesn't know. */
export function settings(params: Record<string, string>, allowed: string[]) {
  const unknown = Object.keys(params).find((k) => !['format', 'limit', ...allowed].includes(k))
  if (unknown) throw new BadSetting(`There is no setting called ${unknown.slice(0, 40)}.`)
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== ''))
}

const problem = (status: number, error: string, headers: Record<string, string> = {}) => Response.json({ error }, { status, headers })

/** Checks the key, counts the request, and answers as JSON, a spreadsheet or map data. */
export async function answer(request: Request, name: string, credit: string | null, find: (params: Record<string, string>, limit: number) => Promise<Record<string, unknown>[]>) {
  const given = request.headers.get('authorization')?.match(/^Bearer (fl_[0-9a-f]{48})$/)?.[1]
  if (!given) return problem(401, 'Send your key in a header: Authorization: Bearer fl_...', { 'WWW-Authenticate': 'Bearer' })
  // One statement both counts and checks, so many requests at once can't slip past the limit.
  const [key] = await sql<{ used: number }[]>`
    UPDATE api_keys SET used = CASE WHEN used_on = current_date THEN used + 1 ELSE 1 END, used_on = current_date
    WHERE key_hash = ${hash(given)} AND revoked_at IS NULL AND expires_at > now() RETURNING used`
  if (!key) return problem(401, 'That key doesn’t work. It may have ended or been stopped.', { 'WWW-Authenticate': 'Bearer' })
  if (key.used > A_DAY) return problem(429, `This key has used its ${A_DAY} requests for today.`)

  const params = Object.fromEntries(new URL(request.url).searchParams)
  const format = params.format ?? 'json'
  if (!['json', 'csv', 'geojson'].includes(format)) return problem(400, 'format must be json, csv or geojson.')
  const limit = Number(params.limit ?? 100)
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) return problem(400, 'limit must be a whole number from 1 to 500.')
  let rows
  try {
    rows = await find(params, limit)
  } catch (e) {
    if (e instanceof BadSetting) return problem(400, e.message)
    throw e
  }
  if (format === 'csv') return csvResponse(credit ? rows.map((r) => ({ ...r, credit })) : rows, name)
  if (format === 'geojson') return Response.json({ ...toGeoJson(rows), ...(credit && { credit }) }, { headers: { 'Content-Type': 'application/geo+json' } })
  return Response.json({ data: rows, ...(credit && { credit }), left_today: A_DAY - key.used })
}
