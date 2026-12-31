/** Turns rows into files other programs can open. */
type Rows = Record<string, unknown>[]

/** A spreadsheet runs a cell that starts with = + - or @ as a formula. A quote mark in front keeps it as plain text. */
const cell = (v: unknown): string => {
  const text = v === null || v === undefined ? '' : String(v)
  const safe = typeof v === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}
export function toCsv(rows: Rows): string {
  if (!rows.length) return ''
  const names = Object.keys(rows[0])
  return [names.join(','), ...rows.map((r) => names.map((n) => cell(r[n])).join(','))].join('\r\n') + '\r\n'
}

/** For map programs. Rows with no position are left out, because this format has nowhere to put them. */
export function toGeoJson(rows: Rows) {
  return {
    type: 'FeatureCollection',
    features: rows.filter((r) => r.lat !== null).map(({ lat, lng, ...properties }) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties,
    })),
  }
}
export const csvResponse = (rows: Rows, name: string) => new Response(toCsv(rows), {
  headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` },
})
