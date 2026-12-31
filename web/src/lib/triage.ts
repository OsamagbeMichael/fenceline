import type { TipKind } from './types'

/**
 * Puts the most urgent public reports first. Plain rules, not a black box: every point has a reason
 * the reader can see and disagree with. A person still decides what happens to each report.
 */
const BASE: Record<TipKind, number> = {
  danger: 70, kidnapping: 60, banditry: 55, robbery: 50, farm: 40, gang: 40, intrusion: 35, vehicle: 35, road: 30, other: 15,
}
const URGENT = /\b(gun|guns|armed|weapon|weapons|shoot|shooting|shots|hostage|abduct\w*|kidnap\w*|bleeding|injured|fire|now)\b/i
const DETAIL = /\b(road|bridge|market|school|church|mosque|farm|junction|village|street|station|motorbike\w*|car|bus|truck)\b/i

export function triage(kind: TipKind, body: string, nearby: number): { score: number; reasons: string[] } {
  let score = BASE[kind]
  const reasons = [`Type of report: ${score}`]
  const add = (points: number, why: string) => {
    score += points
    reasons.push(`${why}: +${points}`)
  }
  if (URGENT.test(body)) add(15, 'Mentions a weapon, an injury or danger now')
  if (DETAIL.test(body) && body.length >= 25) add(5, 'Names a place or vehicle')
  if (nearby > 0) add(10, nearby === 1 ? '1 open incident in the same area' : `${nearby} open incidents in the same area`)
  return { score: Math.min(100, score), reasons }
}
