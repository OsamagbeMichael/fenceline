import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { sql } from './db'
import { type Action, can } from './permissions'
import type { Role, User } from './types'

const COOKIE = 'fenceline_session'
const HOURS = 12 // one shift

export const HOME: Record<Role, string> = {
  commissioner: '/command', commander: '/command', operator: '/desk', officer: '/unit', analyst: '/map',
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

export async function startSession(userId: number) {
  const token = randomBytes(32).toString('hex')
  await sql`DELETE FROM sessions WHERE expires_at < now()`
  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${hash(token)}, ${userId}, now() + make_interval(hours => ${HOURS}))`
  await setCookie(token, HOURS)
}

async function setCookie(token: string, hours: number) {
  ;(await cookies()).set(COOKIE, token, {
    httpOnly: true, // page scripts can't read it
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: Math.round(hours * 3600),
    path: '/',
  })
}

/** Stay signed in for at least this many hours from now. */
export async function keepSession(hours: number) {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return
  const [row] = await sql<{ left: number }[]>`
    UPDATE sessions SET expires_at = greatest(expires_at, now() + make_interval(hours => ${hours}))
    WHERE token_hash = ${hash(token)} AND expires_at > now() RETURNING extract(epoch FROM expires_at - now())::float8 / 3600 AS left`
  if (row) await setCookie(token, row.left)
}

/** Practice: change role. The old sign-in lasts 10 more seconds, or a page that is still checking for news would be signed out halfway. */
export async function switchSession(userId: number) {
  const token = (await cookies()).get(COOKIE)?.value
  if (token) await sql`UPDATE sessions SET expires_at = least(expires_at, now() + interval '10 seconds') WHERE token_hash = ${hash(token)}`
  await startSession(userId)
}

export async function endSession() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await sql`DELETE FROM sessions WHERE token_hash = ${hash(token)}`
  jar.delete(COOKIE)
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const [user] = await sql<User[]>`
    SELECT u.id, u.name, u.role, u.unit_id AS "unitId" FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hash(token)} AND s.expires_at > now()`
  return user ?? null
}

/** For pages and actions: sends anyone else to the place they belong. */
export async function requireCan(action: Action): Promise<User> {
  const user = await currentUser()
  if (!user) redirect('/')
  if (!can(user.role, action)) redirect(HOME[user.role])
  return user
}

/** For data addresses: null means answer 401. */
export async function userWho(action: Action): Promise<User | null> {
  const user = await currentUser()
  return user && can(user.role, action) ? user : null
}
