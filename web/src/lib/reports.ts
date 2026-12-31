import 'server-only'
import { createHmac, randomInt } from 'node:crypto'
import { sql } from './db'
import { log, openIncident } from './incidents'
import type { LatLng } from './geo'
import { centreOf, lgas, placeOf } from './places'
import { triage } from './triage'
import type { Channel, JoinedTip, Kind, Tip, TipKind } from './types'

/** What the public sends us. */

type NewTip = {
  channel: Channel; kind: TipKind; state: string; lga: string; body: string
  sender?: string; practice?: boolean; at?: LatLng; feed?: boolean
}

export async function saveTip(tip: NewTip): Promise<string> {
  // Match the area to the official list where we can. Keep what was typed where we can't.
  const lga = lgas(tip.state).find((name) => name.toLowerCase() === tip.lga.trim().toLowerCase()) ?? (tip.lga.trim() || null)
  const [{ nearby }] = await sql<{ nearby: number }[]>`
    SELECT count(*)::int AS nearby FROM incidents
    WHERE state = ${tip.state} AND lga = ${lga} AND status <> 'closed' AND archived_at IS NULL`
  const { score, reasons } = triage(tip.kind, tip.body, nearby)
  const code = String(randomInt(10_000_000, 100_000_000))
  // A one-way token instead of the number: it matches a second call from the same phone, and can't be turned back.
  const sender = tip.sender ? createHmac('sha256', process.env.STREAM_SECRET!).update(tip.sender).digest('hex') : null
  await sql`
    INSERT INTO tips (code, channel, kind, state, lga, body, sender, score, reasons, practice, lat, lng, feed)
    VALUES (${code}, ${tip.channel}, ${tip.kind}, ${tip.state}, ${lga}, ${tip.body}, ${sender}, ${score}, ${sql.json(reasons)},
            ${tip.practice ?? false}, ${tip.at?.lat ?? null}, ${tip.at?.lng ?? null}, ${tip.feed ?? false})`
  return code
}

export const listTips = () => sql<Tip[]>`
  SELECT t.id, t.code, t.channel, t.kind, t.state, t.lga, t.body, t.score, t.reasons, t.status, t.practice, t.lat, t.lng,
         t.created_at AS "createdAt", i.reference AS incident,
         CASE WHEN m.id IS NOT NULL THEN json_build_object('id', m.id, 'reference', m.reference) END AS match
  FROM tips t LEFT JOIN incidents i ON i.id = t.incident_id
  -- Two reports of one event should make one incident. Same area or within about 5 km, same day, and a type that fits.
  LEFT JOIN LATERAL (
    SELECT o.id, o.reference FROM incidents o
    WHERE t.status IN ('new', 'verified') AND o.status <> 'closed' AND o.archived_at IS NULL AND o.state = t.state
      AND (o.kind = t.kind OR t.kind IN ('danger', 'other') OR o.kind = 'other')
      AND abs(extract(epoch FROM o.created_at - t.created_at)) < 86400
      AND (o.lga = t.lga OR (abs(o.lat - t.lat) < 0.045 AND abs(o.lng - t.lng) < 0.045))
    ORDER BY (o.kind = t.kind) DESC, o.id DESC LIMIT 1
  ) m ON true
  ORDER BY (t.status IN ('promoted', 'dismissed')), t.score DESC, t.created_at LIMIT 40`

export const joinedTips = (incidentId: number) => sql<JoinedTip[]>`
  SELECT id, channel, body, created_at AS "createdAt" FROM tips WHERE incident_id = ${incidentId} ORDER BY created_at`

/** The report describes something we already have open. It adds weight to that incident and opens nothing new. */
export async function joinTip(id: number, incidentId: number, userId: number): Promise<string | null> {
  return sql.begin(async (tx) => {
    const [incident] = await tx<{ reference: string }[]>`
      SELECT reference FROM incidents WHERE id = ${incidentId} AND status <> 'closed' AND archived_at IS NULL FOR UPDATE`
    if (!incident) return null
    const [tip] = await tx<{ code: string }[]>`
      UPDATE tips SET status = 'promoted', incident_id = ${incidentId}
      WHERE id = ${id} AND status IN ('new', 'verified') RETURNING code`
    if (!tip) return null
    await log(tx, userId, 'added report', { incidentId, detail: `Report ${tip.code}` })
    return incident.reference
  })
}

export async function tipProgress(code: string): Promise<string | null> {
  const [tip] = await sql<{ status: Tip['status']; incident: string | null }[]>`
    SELECT t.status, i.status AS incident FROM tips t LEFT JOIN incidents i ON i.id = t.incident_id WHERE t.code = ${code}`
  if (!tip) return null
  if (tip.status === 'promoted') return tip.incident === 'closed' ? 'Responders have closed this case.' : 'Responders have this report.'
  return { new: 'Your report is waiting to be checked.', verified: 'Someone has checked your report.', dismissed: 'Your report was checked and closed.' }[tip.status]
}

export async function reviewTip(id: number, to: 'verified' | 'promoted' | 'dismissed', userId: number): Promise<string | null> {
  return sql.begin(async (tx) => {
    const [tip] = await tx<Tip[]>`SELECT * FROM tips WHERE id = ${id} AND status IN ('new', 'verified') FOR UPDATE`
    if (!tip || (to === 'verified' && tip.status === 'verified')) return null
    let incident: { id: number; reference: string } | null = null
    if (to === 'promoted') {
      incident = await openIncident(tx, {
        source: 'tip', kind: tip.kind === 'danger' ? 'other' : (tip.kind as Kind), summary: tip.body, practice: tip.practice,
        priority: tip.score >= 65 ? 'high' : tip.score >= 40 ? 'medium' : 'low', state: tip.state, lga: tip.lga,
        ...(tip.lat !== null ? { lat: tip.lat, lng: tip.lng } : centreOf(tip.state, tip.lga)),
      }, userId)
    }
    await tx`UPDATE tips SET status = ${to}, incident_id = ${incident?.id ?? null} WHERE id = ${id}`
    await log(tx, userId, `${to} report`, { incidentId: incident?.id, detail: `Report ${tip.code}` })
    return incident?.reference ?? to
  })
}

export async function addPin(
  pin: { lat: number; lng: number; kind: Kind; priority: 'low' | 'medium' | 'high'; summary: string }, userId: number,
): Promise<string | null> {
  const place = placeOf(pin)
  if (!place.state) return null
  return sql.begin(async (tx) => (await openIncident(tx, { ...pin, ...place, source: 'pin', practice: true }, userId)).reference)
}
