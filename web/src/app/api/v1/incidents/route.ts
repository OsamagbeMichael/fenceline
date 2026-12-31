import { answer, BadSetting, settings } from '@/lib/api-key'
import { confidence } from '@/lib/confidence'
import { listIncidents } from '@/lib/incidents'
import { isState } from '@/lib/places'
import { KIND_TEXT } from '@/lib/workflow'

/** Newest first. `before` takes the last id you were given and answers with the next page. */
export const GET = (request: Request) => answer(request, 'incidents', null, async (params, limit) => {
  const p = settings(params, ['state', 'kind', 'open', 'before'])
  if (p.state && !isState(p.state)) throw new BadSetting('state isn’t one we know.')
  if (p.kind && !Object.hasOwn(KIND_TEXT, p.kind)) throw new BadSetting('kind isn’t one we know.')
  if (p.open && !['true', 'false'].includes(p.open)) throw new BadSetting('open must be true or false.')
  if (p.before && !/^[1-9]\d{0,8}$/.test(p.before)) throw new BadSetting('before must be the id of an incident.')
  const incidents = await listIncidents({
    newest: true, limit, openOnly: p.open === 'true', state: p.state, kind: p.kind, before: p.before ? Number(p.before) : undefined,
  })
  // Chosen field by field, so a new column can't leak out by accident. What the public wrote stays private.
  return incidents.map((i) => {
    const { level, why } = confidence(i)
    return {
      id: i.id, reference: i.reference, kind: i.kind, priority: i.priority, status: i.status, outcome: i.outcome, source: i.source,
      confidence: level, confidence_reason: why, state: i.state, lga: i.lga, lat: i.lat, lng: i.lng, exact: i.lat !== null && !i.guessed, agency: i.agency,
      created_at: i.createdAt, practice: i.practice,
    }
  })
})
