/**
 * Loads real events in Nigeria from the Uppsala Conflict Data Program (https://ucdp.uu.se, CC BY 4.0).
 *
 *   npm run history                       loads db/history/nigeria.csv, which is already in this project
 *   npm run history -- a.csv b.csv        makes nigeria.csv again from the programme's own files, then loads it
 *
 * The programme's world file is about 300 MB, so it is read as a stream and only Nigeria is kept.
 */
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import postgres from 'postgres'
import { inShape, type Shape } from '../src/lib/geo.ts'
import { toCsv } from '../src/lib/export.ts'

const OURS = new URL('../../db/history/nigeria.csv', import.meta.url)
const NIGERIA = '475' // the programme's number for the country

/** Reads a CSV one row at a time. Quoted cells may hold commas and line breaks. */
async function* rows(file: string | URL): AsyncGenerator<Record<string, string>> {
  let names: string[] | null = null
  let row: string[] = [], text = '', quoted = false, ending = false
  const finish = () => {
    row.push(text)
    text = ''
    const done = row
    row = []
    if (!names) { names = done.map((n) => n.replace(/^\uFEFF/, '')); return null }
    return done.length === names.length ? Object.fromEntries(names.map((n, i) => [n, done[i]])) : null
  }
  for await (const chunk of createReadStream(file, 'utf8')) {
    for (const c of chunk as string) {
      if (quoted) {
        if (!ending) { if (c === '"') ending = true; else text += c; continue }
        ending = false
        if (c === '"') { text += '"'; continue } // two quote marks mean one real one
        quoted = false // that quote mark closed the cell, so carry on and read this character normally
      }
      if (c === '"' && text === '') quoted = true
      else if (c === ',') { row.push(text); text = '' }
      else if (c === '\n') { const done = finish(); if (done) yield done }
      else if (c !== '\r') text += c
    }
  }
  if (text || row.length) { const done = finish(); if (done) yield done }
}

type Area = { properties: { code: string; name: string }; geometry: Shape }
const read = (file: string): Area[] => JSON.parse(readFileSync(new URL(`../public/geo/${file}`, import.meta.url), 'utf8')).features
const states = read('states.json')
const lgas = new Map(states.map((s) => [s.properties.code, read(`lga/${s.properties.code}.json`)]))
const KIND: Record<string, string> = { 1: 'state', 2: 'groups', 3: 'civilians' }

function tidy(r: Record<string, string>, provisional: boolean) {
  const at = { lat: Number(r.latitude), lng: Number(r.longitude) }
  const near = Number(r.where_prec) // 1 is the exact place, 2 near it, 3 the local area, 4 the state, 5 and up is vaguer
  const state = near <= 4 ? states.find((s) => inShape(at, s.geometry))?.properties.code : undefined
  const lga = state && near <= 3 ? lgas.get(state)!.find((a) => inShape(at, a.geometry))?.properties.name : undefined
  // Some drafts name a person's account. What matters is that it was a post, so the name stays out.
  const office = [...new Set((r.source_office ?? '').split(/[;,]/).map((s) => s.trim()).filter(Boolean).map((s) => (s.includes('@') ? 'A post on X' : s)))]
  return {
    id: Number(r.id), happened_on: r.date_start.slice(0, 10), ended_on: r.date_end.slice(0, 10), kind: KIND[r.type_of_violence],
    side_a: r.side_a, side_b: r.side_b, state: state ?? null, lga: lga ?? null, place: r.where_coordinates.replace(/ lga$/i, ' area') || null, lat: at.lat, lng: at.lng,
    exact: near <= 2, deaths_low: Number(r.low), deaths: Number(r.best), deaths_high: Number(r.high),
    source: office.slice(0, 4).join(', ') || null, source_count: Math.max(1, Number(r.number_of_sources) || office.length),
    provisional, unchecked: r.code_status !== 'Clear',
  }
}
type Event = ReturnType<typeof tidy>

const files = process.argv.slice(2)
if (files.length) {
  const events = new Map<number, Event>() // by number, so an event in two files is kept once, the later file winning
  for (const file of files) {
    const monthly = /GEDEvent_v\d+_0/i.test(file) // the monthly files are first drafts. The yearly one is final
    let kept = 0
    for await (const r of rows(file)) if (r.country_id === NIGERIA) { const e = tidy(r, monthly); events.set(e.id, e); kept++ }
    console.log(`${file.split('/').at(-1)}: ${kept} events in Nigeria`)
  }
  mkdirSync(new URL('.', OURS), { recursive: true })
  writeFileSync(OURS, toCsv([...events.values()].sort((a, b) => a.happened_on.localeCompare(b.happened_on) || a.id - b.id)))
}
if (!existsSync(OURS)) throw new Error('No db/history/nigeria.csv yet. The README says where to get the files.')

const list: Event[] = []
for await (const r of rows(OURS)) {
  // "best" can fall outside low and high in the source by mistake. Widen the range, never change the best figure.
  const [low, best, high] = [Number(r.deaths_low), Number(r.deaths), Number(r.deaths_high)]
  list.push({
    ...r, id: Number(r.id), lat: Number(r.lat), lng: Number(r.lng), exact: r.exact === 'true', provisional: r.provisional === 'true', unchecked: r.unchecked === 'true',
    deaths_low: Math.min(low, best), deaths: best, deaths_high: Math.max(high, best), source_count: Number(r.source_count),
    state: r.state || null, lga: r.lga || null, place: r.place || null, source: r.source || null,
  } as Event)
}
const sql = postgres(process.env.DATABASE_URL!)
await sql.begin(async (tx) => {
  await tx`DELETE FROM events` // replaced in one go: if anything fails, the old record stays
  for (let i = 0; i < list.length; i += 1000) await tx`INSERT INTO events ${tx(list.slice(i, i + 1000))}`
})
console.log(`Loaded ${list.length} real events.`)
await sql.end()
