'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { makeKey, revokeKey } from '@/lib/api-key'
import { endSession, HOME, keepSession, requireCan, startSession, switchSession } from '@/lib/auth'
import { answerAlarm, askNow, endShift, saveCover, startShift } from '@/lib/cover'
import { sql } from '@/lib/db'
import { recallDrone, reportFlight, sendDrone, sendToAlarm } from '@/lib/drones'
import { clearPractice, confirmAlert, dismissAlert, log, moveIncident, openIncident, placeCamera, saveZone } from '@/lib/incidents'
import { endBreak, removePlace, savePlace, startBreak } from '@/lib/guard'
import { agree, changePlan, moveOperation, planOperation, setIncident, setUnit } from '@/lib/operations'
import { hashPassword, passwordMatches } from '@/lib/password'
import { ROLES } from '@/lib/permissions'
import { messageReport } from '@/lib/message-report'
import { phoneMenu } from '@/lib/phone-menu'
import { isState, lgas, placeOf, stateAt, STATES } from '@/lib/places'
import { isPractice, PRACTICE_SITE } from '@/lib/practice'
import { feedOnce, startFeed } from '@/lib/practice-feed'
import { addPin, joinTip, reviewTip, saveTip, tipProgress } from '@/lib/reports'
import type { Kind, Role, TipKind } from '@/lib/types'
import { acceptHandover, approveHandover, recordSighting, resetPracticeVehicle } from '@/lib/vehicles'
import { AGENCIES, KINDS, OUTCOMES, PRIORITIES } from '@/lib/workflow'
import { addWatch, removeWatch, seenWatch } from '@/lib/watches'
import { zoneProblem } from '@/lib/zone'

/** Every action here can be called by anyone on the internet, so each one checks who is asking. */

type Account = { id: number; role: Role; password_hash: string }

// Counts wrong passwords per email. Kept in memory: enough for one server, reset by a restart.
const failures = new Map<string, { count: number; until: number }>()
const nobody = hashPassword('no such account')

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  const parsed = z
    .object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) })
    .safeParse(Object.fromEntries(form))
  if (!parsed.success) return 'Enter your email and password.'
  const { email, password } = parsed.data

  const record = failures.get(email)
  if (record && record.until > Date.now() && record.count >= 8) return 'Too many tries. Wait 5 minutes.'

  const [account] = await sql<Account[]>`SELECT id, role, password_hash FROM users WHERE email = ${email}`
  // Hash even when the account doesn't exist, so the answer time gives nothing away.
  const right = await passwordMatches(password, account?.password_hash ?? (await nobody))
  if (!account || !right) {
    if (failures.size > 1000) failures.clear()
    const count = record && record.until > Date.now() ? record.count + 1 : 1
    failures.set(email, { count, until: Date.now() + 5 * 60_000 })
    return 'That email and password don’t match.'
  }
  failures.delete(email)
  await startSession(account.id)
  redirect(HOME[account.role])
}

export async function demoSignIn(form: FormData) {
  if (process.env.DEMO_LOGIN !== 'true') redirect('/')
  const role = z.enum(ROLES).parse(form.get('role'))
  const [account] = await sql<Account[]>`SELECT id, role FROM users WHERE role = ${role} ORDER BY id LIMIT 1`
  if (!account) throw new Error('No demo accounts yet. Run: npm run seed')
  await switchSession(account.id)
  if (form.get('go') === 'guard') {
    const [post] = await sql<{ id: number }[]>`SELECT id FROM places WHERE camera_id = 'guard-room' AND kind = 'post' AND removed_at IS NULL ORDER BY id LIMIT 1`
    await endShift(account.id)
    await startShift(1, post?.id ?? null, account.id)
    redirect('/desk?camera=guard-room&story=1')
  }
  redirect(form.get('go') === 'exercise' ? '/exercise' : form.get('go') === 'cover' ? '/cover' : form.get('go') === 'drones' ? '/drones' : HOME[role])
}

export async function signOut() {
  await endSession()
  redirect('/')
}

const id = z.number().int().positive().max(2 ** 31 - 1)
const text = (max: number) => z.string().trim().min(1).max(max)
const spot = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }

export async function confirmAlertAction(alertId: number) {
  const user = await requireCan('review')
  return confirmAlert(id.parse(alertId), user.id)
}

export async function dismissAlertAction(alertId: number): Promise<boolean> {
  const user = await requireCan('review')
  return dismissAlert(id.parse(alertId), user.id)
}

export async function startShiftAction(hours: number, placeId: number | null) {
  const user = await requireCan('review')
  const length = z.number().int().min(1).max(12).parse(hours)
  await startShift(length, id.nullable().parse(placeId), user.id)
  await keepSession(length + 1) // signing in lasts 12 hours, and the alarm must not sign the guard out halfway
}
export async function endShiftAction() {
  await endShift((await requireCan('review')).id)
}
export async function answerAlarmAction(alarmId: number): Promise<boolean> {
  const user = await requireCan('review')
  return answerAlarm(id.parse(alarmId), user)
}

type Sent = { flight: number } | { problem: string }
export async function sendDroneAction(unitId: string, to: string): Promise<Sent> {
  const user = await requireCan('dispatch')
  return sendDrone(text(50).parse(unitId), text(50).parse(to), user)
}
export async function sendDroneToAlarmAction(alarmId: number): Promise<Sent> {
  const user = await requireCan('dispatch')
  return sendToAlarm(id.parse(alarmId), user)
}
export async function recallDroneAction(flightId: number): Promise<boolean> {
  return recallDrone(id.parse(flightId), (await requireCan('dispatch')).id)
}
export async function reportFlightAction(flightId: number): Promise<number | null> {
  const user = await requireCan('dispatch')
  return reportFlight(id.parse(flightId), user)
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable()
const coverForm = z.object({
  commanderAfter: z.number().int().min(15).max(900), commissionerAfter: z.number().int().max(1800),
  checkEvery: z.number().int().min(5).max(120).nullable(), patrolEvery: z.number().int().min(5).max(480).nullable(), nightFrom: time, nightTo: time,
})
export async function saveCoverAction(settings: z.infer<typeof coverForm>): Promise<string | null> {
  const user = await requireCan('cover')
  const s = coverForm.parse(settings)
  if (s.commissionerAfter <= s.commanderAfter) return 'The commissioner must be called after the commander.'
  if (!s.nightFrom !== !s.nightTo) return 'Give both hours, or neither.'
  if (s.nightFrom && s.nightFrom === s.nightTo) return 'The two hours can’t be the same.'
  await saveCover(s, user.id)
  return null
}
export async function breakAction(minutes: number | null) {
  const user = await requireCan('review')
  if (minutes === null) await endBreak(user.id)
  else await startBreak(z.number().int().min(1).max(30).parse(minutes), user.id)
}

const wait = z.number().int().min(15).max(3600)
const shape = { cameraId: text(50), name: text(60), zone: z.array(z.tuple([z.number(), z.number()])).max(12) }
const placeForm = z.discriminatedUnion('kind', [
  z.object({ ...shape, kind: z.literal('post'), stillAfter: wait, awayAfter: wait, stay: z.null() }),
  z.object({ ...shape, kind: z.literal('stop'), stillAfter: z.null(), awayAfter: z.null(), stay: z.number().int().min(1).max(600) }),
])
export async function savePlaceAction(placeId: number | null, place: z.infer<typeof placeForm>): Promise<string | null> {
  const user = await requireCan('cover')
  const p = placeForm.safeParse(place)
  if (!p.success) return 'Give it a name.'
  const problem = zoneProblem(p.data.zone)
  if (!problem) await savePlace(id.nullable().parse(placeId), p.data, user.id)
  return problem
}
export async function removePlaceAction(placeId: number) {
  const user = await requireCan('cover')
  await removePlace(id.parse(placeId), user.id)
}
export async function askNowAction(): Promise<number> {
  return askNow((await requireCan('cover')).id)
}

export async function saveZoneAction(cameraId: string, zone: unknown): Promise<string | null> {
  const user = await requireCan('zone')
  const points = z.array(z.tuple([z.number(), z.number()])).max(12).parse(zone)
  const problem = zoneProblem(points)
  if (!problem) await saveZone(z.string().max(50).parse(cameraId), points, user.id)
  return problem
}

export async function placeCameraAction(cameraId: string, lat: number, lng: number): Promise<boolean> {
  const user = await requireCan('zone')
  const at = z.object(spot).parse({ lat, lng })
  if (!stateAt(at)) return false
  await placeCamera(z.string().max(50).parse(cameraId), at.lat, at.lng, user.id)
  return true
}

const move = z.discriminatedUnion('to', [
  z.object({ id, to: z.literal('acknowledged') }),
  z.object({ id, to: z.literal('dispatched'), unitId: text(50) }),
  z.object({ id, to: z.literal('arrived'), detail: z.literal('Practice unit').optional() }),
  z.object({ id, to: z.literal('closed'), outcome: z.enum(OUTCOMES) }),
])
const BEFORE = { acknowledged: 'sent', dispatched: 'acknowledged', arrived: 'dispatched', closed: 'arrived' } as const
const NEEDS = { acknowledged: 'acknowledge', dispatched: 'dispatch', arrived: 'arrive', closed: 'close' } as const

export async function moveIncidentAction(request: z.infer<typeof move>): Promise<boolean> {
  const m = move.parse(request)
  const user = await requireCan(NEEDS[m.to])
  // An officer can only update the incident their own unit was sent to.
  const onlyUnit = user.role === 'officer' ? (user.unitId ?? 'none') : undefined
  return moveIncident({ ...m, from: BEFORE[m.to], onlyUnit }, user.id)
}

export async function clearPracticeAction(onlyExercise = false): Promise<number> {
  const user = await requireCan('clear')
  return clearPractice(user.id, onlyExercise === true)
}

export async function startFeedAction() {
  const user = await requireCan('clear')
  if (!isPractice()) throw new Error('The practice feed is off on a real site')
  await startFeed(user.id)
}
export async function feedAction(): Promise<boolean> {
  await requireCan('clear')
  if (!isPractice()) throw new Error('The practice feed is off on a real site')
  return feedOnce()
}

/** Clears the last exercise. Returns the newest practice alert, so the page can tell a new one apart. */
export async function startExerciseAction(): Promise<number> {
  const user = await requireCan('dispatch')
  await clearPractice(user.id, true)
  const [{ last }] = await sql<{ last: number }[]>`SELECT coalesce(max(id), 0)::int AS last FROM alerts WHERE camera_id = 'exercise'`
  return last
}

/** The AI missed the person, so someone reports it by hand. */
export async function reportMissedAction(): Promise<number> {
  const user = await requireCan('review')
  const at = PRACTICE_SITE
  return sql.begin(async (tx) => (await openIncident(tx, {
    source: 'patrol', kind: 'intrusion', priority: 'high', summary: 'Person in the yard. The camera missed them.', practice: true, ...at, ...placeOf(at),
  }, user.id)).id)
}

export async function addPinAction(pin: unknown): Promise<string | null> {
  const user = await requireCan('pin')
  return addPin(
    z.object({ ...spot, kind: z.enum(KINDS as [Kind, ...Kind[]]), priority: z.enum(PRIORITIES as ['high', 'medium', 'low']), summary: text(500) }).parse(pin),
    user.id,
  )
}

export async function recordSightingAction(vehicleId: number, at: unknown): Promise<boolean> {
  const user = await requireCan('vehicles')
  return recordSighting(id.parse(vehicleId), z.object({ ...spot, place: text(120) }).parse(at), user.id)
}
export async function resetPracticeVehicleAction(vehicleId: number) {
  await requireCan('vehicles')
  await resetPracticeVehicle(id.parse(vehicleId))
}
export async function approveHandoverAction(vehicleId: number): Promise<boolean> {
  const user = await requireCan('handover')
  return approveHandover(id.parse(vehicleId), user.id)
}
export async function acceptHandoverAction(handoverId: number): Promise<boolean> {
  const user = await requireCan('handover')
  return acceptHandover(id.parse(handoverId), user.id)
}

export async function reviewTipAction(tipId: number, to: 'verified' | 'promoted' | 'dismissed') {
  const user = await requireCan('tips')
  return reviewTip(id.parse(tipId), z.enum(['verified', 'promoted', 'dismissed']).parse(to), user.id)
}

export async function joinTipAction(tipId: number, incidentId: number): Promise<string | null> {
  const user = await requireCan('tips')
  return joinTip(id.parse(tipId), id.parse(incidentId), user.id)
}

// The public form has no sign-in, so slow down anyone sending a flood. In memory: enough for one server.
let recent: number[] = []
function flooded(): boolean {
  recent = recent.filter((t) => t > Date.now() - 60_000)
  if (recent.length >= 30) return true
  recent.push(Date.now())
  return false
}
const FLOODED = 'Too many reports right now. Try again in a minute. If someone is in danger, call 112.'
const TIP_KINDS = ['danger', ...KINDS] as [TipKind, ...TipKind[]]
export type ReportState = { code?: string; error?: string } | null

export async function sendReport(_: ReportState, form: FormData): Promise<ReportState> {
  if (form.get('website')) return { code: '00000000' } // a hidden box that only robots fill in
  const parsed = z
    .object({ kind: z.enum(TIP_KINDS), state: z.string().refine(isState), lga: z.string().trim().max(60), body: text(1000) })
    .safeParse(Object.fromEntries(form))
  if (!parsed.success) return { error: 'Choose what happened and the state, and say what you saw.' }
  if (flooded()) return { error: FLOODED }
  return { code: await saveTip({ ...parsed.data, channel: 'web', practice: isPractice() }) }
}

/** One tap for someone in danger: no form, only where they are. In practice mode the place is invented, never theirs. */
export async function sendDanger(position: unknown): Promise<ReportState> {
  const parsed = z.object({ ...spot, within: z.number().min(0) }).safeParse(position)
  const at = isPractice() ? PRACTICE_SITE : parsed.success ? { lat: parsed.data.lat, lng: parsed.data.lng } : null
  if (!at) return { error: 'We didn’t get your position. Call 112.' }
  const { state, lga } = placeOf(at)
  if (!state) return { error: 'That position is outside Nigeria, so nobody here can respond. Call your local emergency number.' }
  if (flooded()) return { error: FLOODED }
  const within = isPractice() || !parsed.success ? '' : ` Right to within ${Math.ceil(parsed.data.within)} metres.`
  return {
    code: await saveTip({ channel: 'web', kind: 'danger', state, lga: lga ?? '', at, body: `Asked for help with one tap.${within}`, practice: isPractice() }),
  }
}

export async function checkReport(_: string | null, form: FormData): Promise<string | null> {
  const code = z.string().regex(/^\d{8}$/).safeParse(String(form.get('code')).trim())
  if (!code.success) return 'The code has 8 digits.'
  return (await tipProgress(code.data)) ?? 'We can’t find that code.'
}

const practicePhone = (phone: string) => `practice:${z.uuid().parse(phone)}` // stands in for the caller's number

/** The practice phone on the Reports page. It runs the same menu a phone company would call. */
export async function phoneAction(typed: string, phone: string): Promise<string> {
  await requireCan('tips')
  const reply = phoneMenu(z.string().max(1500).parse(typed), STATES())
  if (!reply.report) return reply.text
  return `END Thank you. Your code is ${await saveTip({ ...reply.report, channel: 'phone', sender: practicePhone(phone), practice: true })}`
}

/** The practice phone's SMS and WhatsApp. A real line would need a paid account with a phone company or Meta. */
export async function messageAction(channel: 'sms' | 'whatsapp', messages: string[], shared: boolean, phone: string): Promise<{ text: string; done: boolean }> {
  await requireCan('tips')
  const by = z.enum(['sms', 'whatsapp']).parse(channel)
  const at = by === 'whatsapp' && z.boolean().parse(shared) ? PRACTICE_SITE : undefined
  const place = at && placeOf(at)
  const reply = messageReport(z.array(z.string().max(500)).max(10).parse(messages), STATES(), lgas, place?.state ? { state: place.state, lga: place.lga } : undefined)
  if ('ask' in reply) return { text: reply.ask, done: false }
  return { text: `Thank you. Your code is ${await saveTip({ ...reply.report, channel: by, at, sender: practicePhone(phone), practice: true })}. If you are in danger, call 112.`, done: true }
}

const newWatch = z.object({
  name: text(60), kinds: z.array(z.enum(KINDS as [Kind, ...Kind[]])).max(KINDS.length),
  state: z.string().refine(isState).nullable(), lga: z.string().max(60).nullable(),
  points: z.array(z.object(spot)).min(1).max(12).nullable(), km: z.number().min(1).max(100).nullable(),
}).refine((w) => (w.state === null) !== (w.points === null) && (w.points === null) === (w.km === null) && (!w.lga || lgas(w.state ?? '').includes(w.lga)))
export async function addWatchAction(watch: unknown): Promise<number | null> {
  const user = await requireCan('view')
  return addWatch(newWatch.parse(watch), user.id)
}
export async function removeWatchAction(watchId: number) {
  const user = await requireCan('view')
  await removeWatch(id.parse(watchId), user.id)
}
export async function seenWatchAction(watchId: number, upTo: number) {
  const user = await requireCan('view')
  await seenWatch(id.parse(watchId), id.parse(upTo), user.id)
}

export async function makeKeyAction(name: string): Promise<string | null> {
  const user = await requireCan('keys')
  return makeKey(text(60).parse(name), isPractice() ? 7 : 365, user.id)
}
export async function revokeKeyAction(keyId: number) {
  const user = await requireCan('keys')
  await revokeKey(id.parse(keyId), user.id)
}

const agency = z.enum(AGENCIES)
export async function askSupportAction(who: string, incidentId: number | null) {
  const user = await requireCan('support')
  const [to, incident] = [agency.parse(who), id.nullable().parse(incidentId)]
  await sql.begin(async (tx) => {
    await tx`INSERT INTO support_requests (agency, incident_id) VALUES (${to}, ${incident})`
    await log(tx, user.id, 'asked for support', { incidentId: incident ?? undefined, detail: to })
  })
}
export async function agreeSupportAction(requestId: number) {
  const user = await requireCan('support')
  await sql.begin(async (tx) => {
    const [row] = await tx<{ agency: string; incident_id: number | null }[]>`
      UPDATE support_requests SET status = 'agreed' WHERE id = ${id.parse(requestId)} AND status = 'asked' RETURNING agency, incident_id`
    if (row) await log(tx, user.id, 'support agreed', { incidentId: row.incident_id ?? undefined, detail: row.agency })
  })
}
const plan = z.object({
  name: text(80), goal: text(300), area: text(120), lead: agency, startsAt: z.iso.datetime({ offset: true }).nullable(),
  agencies: z.array(agency).min(2).refine((all) => new Set(all).size === all.length),
}).refine((p) => p.agencies.includes(p.lead))
const operator = async () => (await requireCan('operate')).id
export async function planOperationAction(p: unknown): Promise<number> {
  const user = await operator()
  return planOperation(plan.parse(p), user)
}
export async function changePlanAction(operationId: number, version: number, p: unknown): Promise<string | null> {
  const user = await operator()
  return changePlan(id.parse(operationId), id.parse(version), plan.parse(p), user)
}
export async function agreeOperationAction(operationId: number, version: number, who: string, by: string): Promise<string | null> {
  const user = await operator()
  return agree(id.parse(operationId), id.parse(version), agency.parse(who), text(80).parse(by), user)
}
export async function moveOperationAction(operationId: number, version: number, to: string, result: string | null): Promise<string | null> {
  const user = await operator()
  return moveOperation(id.parse(operationId), id.parse(version), z.enum(['Standby', 'Active', 'Ended']).parse(to), text(500).nullable().parse(result), user)
}
export async function operationUnitAction(operationId: number, version: number, unitId: string, join: boolean): Promise<string | null> {
  const user = await operator()
  return setUnit(id.parse(operationId), id.parse(version), text(50).parse(unitId), z.boolean().parse(join), user)
}
export async function operationIncidentAction(operationId: number, version: number, incidentId: number, join: boolean): Promise<string | null> {
  const user = await operator()
  return setIncident(id.parse(operationId), id.parse(version), id.parse(incidentId), z.boolean().parse(join), user)
}
export async function sendMessageAction(who: string, body: string) {
  const user = await requireCan('support')
  await sql`INSERT INTO messages (agency, user_id, body) VALUES (${agency.parse(who)}, ${user.id}, ${text(500).parse(body)})`
}
