import 'server-only'
import type { TransactionSql } from 'postgres'
import { sql } from './db'
import { listIncidents, listUnits, log } from './incidents'
import { asksAgain, blocked, type Plan, type Stage } from './operation-rules'
import { isPractice } from './practice'
import type { Agency, LogEntry } from './types'

export type Answer = { agency: Agency; agreedBy: string | null; agreedAt: string | null }
export type Operation = Omit<Plan, 'agencies'> & {
  id: number; stage: Stage; version: number; practice: boolean; endedAt: string | null; result: string | null; agencies: Answer[]
}
const OPERATION = sql`
  SELECT o.id, o.name, o.goal, o.area, o.lead, o.status AS stage, o.version, o.practice, o.starts_at AS "startsAt", o.ended_at AS "endedAt", o.result,
         (SELECT json_agg(json_build_object('agency', a.agency, 'agreedBy', a.agreed_by, 'agreedAt', a.agreed_at) ORDER BY a.agency <> o.lead, a.agency)
          FROM operation_agencies a WHERE a.operation_id = o.id) AS agencies
  FROM operations o`
/** Open ones first, the most urgent at the top. */
export const listOperations = () => sql<Operation[]>`${OPERATION} ORDER BY array_position(ARRAY['Active', 'Standby', 'Planned', 'Ended'], o.status), o.ended_at DESC, o.name LIMIT 200`

export async function getOperation(id: number) {
  const [operation] = await sql<Operation[]>`${OPERATION} WHERE o.id = ${id}`
  if (!operation) return null
  const [units, incidents, mine, history] = await Promise.all([
    listUnits(), listIncidents({ openOnly: true, limit: 200 }), listIncidents({ operationId: id, limit: 200 }),
    sql<LogEntry[]>`SELECT l.id, u.name, l.action, l.detail, l.at FROM audit_log l JOIN users u ON u.id = l.user_id WHERE l.operation_id = ${id} ORDER BY l.id DESC LIMIT 200`,
  ])
  return { operation, history, incidents: mine, units: units.filter((u) => u.operationId === id), freeUnits: units.filter((u) => !u.operationId), freeIncidents: incidents.filter((i) => !i.operationId) }
}

const CHANGED = 'Someone else changed the plan first.'
/** Every change goes through here: the row is locked, so two people can't change it at once, and an old page can't act on a new plan. */
async function change(id: number, version: number, work: (tx: TransactionSql, now: Operation) => Promise<string | null>): Promise<string | null> {
  return sql.begin(async (tx) => {
    await tx`SELECT 1 FROM operations WHERE id = ${id} FOR UPDATE`
    const [now] = await tx<Operation[]>`${OPERATION} WHERE o.id = ${id}`
    if (!now) return 'That operation doesn’t exist.'
    if (now.version !== version) return CHANGED
    if (now.stage === 'Ended') return 'It has already ended.'
    return work(tx, now)
  })
}

export async function planOperation(plan: Plan, userId: number): Promise<number> {
  return sql.begin(async (tx) => {
    const [{ id }] = await tx<{ id: number }[]>`
      INSERT INTO operations (name, goal, area, lead, starts_at, status, practice)
      VALUES (${plan.name}, ${plan.goal}, ${plan.area}, ${plan.lead}, ${plan.startsAt}, 'Planned', ${isPractice()}) RETURNING id`
    await tx`INSERT INTO operation_agencies ${tx(plan.agencies.map((agency) => ({ operation_id: id, agency })))}`
    await log(tx, userId, 'planned the operation', { operationId: id, detail: `asked ${plan.agencies.join(', ')}` })
    return id
  })
}

export const changePlan = (id: number, version: number, plan: Plan, userId: number) => change(id, version, async (tx, now) => {
  const old = now.agencies.map((a) => a.agency)
  const added = plan.agencies.filter((a) => !old.includes(a)), gone = old.filter((a) => !plan.agencies.includes(a))
  const again = asksAgain({ ...now, agencies: old }, plan)
  if (!again && !added.length && !gone.length && now.name === plan.name) return null
  await tx`UPDATE operations SET name = ${plan.name}, goal = ${plan.goal}, area = ${plan.area}, lead = ${plan.lead}, starts_at = ${plan.startsAt}, version = version + 1 WHERE id = ${id}`
  if (gone.length) {
    await tx`DELETE FROM operation_agencies WHERE operation_id = ${id} AND agency IN ${tx(gone)}`
    await tx`UPDATE units SET operation_id = NULL WHERE operation_id = ${id} AND agency IN ${tx(gone)}`
    await log(tx, userId, 'took out', { operationId: id, detail: gone.join(', ') })
  }
  if (added.length) {
    await tx`INSERT INTO operation_agencies ${tx(added.map((agency) => ({ operation_id: id, agency })))}`
    await log(tx, userId, 'asked to join', { operationId: id, detail: added.join(', ') })
  }
  if (now.name !== plan.name) await log(tx, userId, 'renamed the operation', { operationId: id, detail: `from ${now.name} to ${plan.name}` })
  if (again) {
    await tx`UPDATE operation_agencies SET agreed_by = NULL, agreed_at = NULL WHERE operation_id = ${id}`
    // The old plan goes in the log, so what people first agreed to is never lost.
    await log(tx, userId, 'changed the plan and asked everyone again', { operationId: id, detail: `it was "${now.goal}", ${now.area}, led by ${now.lead}` })
  }
  return null
})

export const agree = (id: number, version: number, agency: Agency, by: string, userId: number) => change(id, version, async (tx) => {
  const [row] = await tx`UPDATE operation_agencies SET agreed_by = ${by}, agreed_at = now() WHERE operation_id = ${id} AND agency = ${agency} AND agreed_by IS NULL RETURNING agency`
  if (row) await log(tx, userId, 'recorded a yes', { operationId: id, detail: `${by}, ${agency}` })
  return null
})

export const moveOperation = (id: number, version: number, to: Stage, result: string | null, userId: number) => change(id, version, async (tx, now) => {
  const problem = blocked(now.stage, to, now.agencies)
  if (problem) return problem
  if (to === 'Ended') {
    if (!result) return 'Write down the result first.'
    await tx`UPDATE operations SET status = 'Ended', ended_at = now(), result = ${result} WHERE id = ${id}`
    await tx`UPDATE units SET operation_id = NULL WHERE operation_id = ${id}` // they are free for the next one. Incidents keep their link
    await log(tx, userId, 'ended the operation', { operationId: id, detail: result })
  } else {
    await tx`UPDATE operations SET status = ${to} WHERE id = ${id}`
    await log(tx, userId, to === 'Active' ? 'started the operation' : 'put it on standby', { operationId: id })
  }
  return null
})

export const setUnit = (id: number, version: number, unitId: string, join: boolean, userId: number) => change(id, version, async (tx, now) => {
  const agreed = now.agencies.filter((a) => a.agreedBy).map((a) => a.agency)
  if (join && !agreed.length) return 'No agency has agreed yet.'
  const [unit] = join
    ? await tx<{ name: string }[]>`UPDATE units SET operation_id = ${id} WHERE id = ${unitId} AND operation_id IS NULL AND agency IN ${tx(agreed)} RETURNING name`
    : await tx<{ name: string }[]>`UPDATE units SET operation_id = NULL WHERE id = ${unitId} AND operation_id = ${id} RETURNING name`
  if (!unit) return join ? 'That unit just joined another operation.' : null
  await log(tx, userId, join ? 'added' : 'took out', { operationId: id, detail: unit.name })
  return null
})

export const setIncident = (id: number, version: number, incidentId: number, join: boolean, userId: number) => change(id, version, async (tx, now) => {
  const [incident] = join
    ? await tx<{ reference: string }[]>`UPDATE incidents SET operation_id = ${id} WHERE id = ${incidentId} AND operation_id IS NULL AND status <> 'closed' AND archived_at IS NULL RETURNING reference`
    : await tx<{ reference: string }[]>`UPDATE incidents SET operation_id = NULL WHERE id = ${incidentId} AND operation_id = ${id} RETURNING reference`
  if (!incident) return join ? 'That incident was just closed or joined another operation.' : null
  await log(tx, userId, join ? 'added' : 'took out', { incidentId, operationId: id, detail: `${incident.reference} ${join ? 'to' : 'from'} ${now.name}` })
  return null
})
