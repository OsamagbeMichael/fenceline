import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'How Fenceline works, and where it fails' }

const STEPS = [
  ['A camera sees someone', 'The software finds people and vehicles in the picture and follows them. An alert needs four pictures in a row with their feet inside the zone. It does not recognise faces.'],
  ['A person checks', 'The software can raise an alert and nothing else. An operator looks at the picture and confirms or dismisses it.'],
  ['If the guard doesn’t answer, someone else is called', 'The guard’s alarm sounds at once. After a minute it calls the commander, then the commissioner. It also calls them if a camera goes dark, the guard misses an awake check, or the guard stops moving at their post.'],
  ['The nearest unit goes', 'The commander sees the nearest free unit and can choose another. The officer’s phone works without signal and sends the taps later.'],
  ['Every step is kept', 'Who did what, and when, goes in a log. The database refuses to change or delete a line.'],
]
const LEVELS = [
  ['Confirmed', 'An operator checked it on camera, or an officer dealt with it on site.'],
  ['Likely', 'Staff reported it, or at least two different phones did.'],
  ['Not confirmed', 'One person reported it, or an officer went and found nobody.'],
  ['False alarm', 'An officer found it wasn’t true, or the person was allowed to be there.'],
]
// Measured by detector/measure/conditions.py on 380 street photos from BDD100K. The README has the full table.
const FOUND = [['Day, clear', 79], ['Day, rain', 72], ['Night, clear', 60], ['Night, rain', 43]] as const

export default function HowPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <p><Link href="/" className="text-xl font-semibold">Fenceline</Link></p>
      <h1 className="mt-6 text-4xl font-semibold text-balance">How Fenceline works, and where it fails</h1>

      <ol className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {STEPS.map(([title, text]) => <li key={title}><h2 className="text-xl font-semibold">{title}</h2><p className="mt-1">{text}</p></li>)}
      </ol>

      <section className="mt-12" aria-labelledby="seen">
        <h2 id="seen" className="text-2xl font-semibold">At night in the rain it misses more than half</h2>
        <p className="mt-1">People it found in 380 street photos:</p>
        <ul className="mt-4 grid gap-2">
          {FOUND.map(([when, share]) => (
            <li key={when} className="grid grid-cols-[7rem_minmax(0,1fr)_3rem] items-center gap-3">
              <span>{when}</span><span className="h-6 bg-raised"><span className="block h-full bg-ink" style={{ width: `${share}%` }} /></span><span className="text-right font-semibold tabular-nums">{share}%</span>
            </li>
          ))}
        </ul>
        <p className="mt-4">These were single photos taken from moving cars. A fixed camera sees the same person many times, so this isn’t the share of intruders it would catch. A real site must be measured on its own video, and a dark one needs lights or a thermal camera.</p>
      </section>

      <section className="mt-12" aria-labelledby="sure">
        <h2 id="sure" className="text-2xl font-semibold">How sure we are of each incident</h2>
        <dl className="mt-3 grid gap-3">
          {LEVELS.map(([level, rule]) => <div key={level} className="grid gap-x-6 sm:grid-cols-[9rem_minmax(0,1fr)]"><dt className="font-semibold">{level}</dt><dd>{rule}</dd></div>)}
        </dl>
        <p className="mt-4">The same phone reporting five times counts once. Reports from the web form carry no phone, so any number of them could be one person, and they never make an incident likely by themselves.</p>
      </section>

      <section id="record" className="mt-12 scroll-mt-6">
        <h2 className="text-2xl font-semibold">What the record of past events misses</h2>
        <p className="mt-2">The History page holds real events from the <a href="https://ucdp.uu.se" className="underline">Uppsala Conflict Data Program</a>, a university project in Sweden. Fenceline didn’t collect them.</p>
        <ul className="mt-3 grid list-disc gap-2 pl-5">
          <li><strong>It only counts groups that can be named.</strong> Attacks by unnamed bandits are left out of every finished year. That hides much of the violence in the north-west: Zamfara has 3 events for 2024, and 157 in the 2026 draft, which still includes them.</li>
          <li>It only holds events where someone reported a death. Other kidnappings and robberies aren’t there.</li>
          <li>It is built from published reports. Places few reporters reach are under-counted, so “none recorded” doesn’t mean safe.</li>
          <li>Sources often disagree on deaths, so we show the lowest and highest figure too.</li>
          <li>The current year is a first draft that the university is still checking. We mark it and never compare it with finished years.</li>
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-semibold">What it doesn’t do yet</h2>
        <ul className="mt-3 grid list-disc gap-2 pl-5">
          <li>Every incident, unit and vehicle outside the History page is invented for practice.</li>
          <li>SMS, WhatsApp and the phone menu work on a practice phone only. Real lines need a phone company.</li>
          <li>It notices when a guard stops moving. It can’t tell sleep from sitting very still, and it doesn’t know who is at the post.</li>
          <li>The drones are practice ones, and their view is drawn in 3D. From the air, the AI usually misses someone lying down.</li>
          <li>A call to the commander rings on their open Fenceline page, not on their phone.</li>
          <li>If the computer running it loses power or internet, it can’t call anyone. It needs a backup supply.</li>
          <li>It hasn’t been tried with a physical camera on a real site, and it isn’t a certified security product.</li>
        </ul>
      </section>

      <p className="mt-12"><Link href="/" className="button button-main">Open Fenceline</Link></p>
    </main>
  )
}
