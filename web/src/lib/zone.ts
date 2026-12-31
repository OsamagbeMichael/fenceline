import type { Point } from './types'

/** The shoelace formula: the area of any shape from its corners. 1 is the whole picture. */
export function area(zone: Point[]): number {
  let twice = 0
  zone.forEach(([x1, y1], i) => {
    const [x2, y2] = zone[(i + 1) % zone.length]
    twice += x1 * y2 - x2 * y1
  })
  return Math.abs(twice) / 2
}

/** Returns what is wrong with a zone, or null when it can be saved. */
export function zoneProblem(zone: Point[]): string | null {
  if (zone.length < 3 || zone.length > 12) return 'A zone needs 3 to 12 corners.'
  if (zone.flat().some((n) => !(n >= 0 && n <= 1))) return 'Keep every corner inside the picture.'
  if (area(zone) < 0.005) return 'This zone is too small. Move the corners apart.'
  return null
}
