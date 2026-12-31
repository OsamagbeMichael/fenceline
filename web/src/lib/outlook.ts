/**
 * A plain guess for the next 7 days: the average of the same weekday over the last 4 weeks.
 * `daily` is 28 counts, oldest first, ending today. Good for planning shifts, not for predicting anyone.
 */
export function outlook(daily: number[]): number[] {
  return Array.from({ length: 7 }, (_, ahead) => {
    const same = [0, 7, 14, 21].map((week) => daily[ahead + week])
    return same.reduce((a, b) => a + b, 0) / 4
  })
}

/** Fewer than this in 28 days is chance, not a pattern, so we don't give a number. */
export const ENOUGH = 4

/**
 * The same guess for one small area. An area alone has too few incidents to show which weekdays are busy,
 * so it keeps its own weekly total and borrows the shape of the week from everywhere being shown.
 */
export function areaOutlook(total: number, everywhere: number[]): number[] | null {
  const week = everywhere.reduce((a, b) => a + b, 0)
  if (total < ENOUGH || week === 0) return null
  return everywhere.map((n) => (total / 4) * (n / week))
}
