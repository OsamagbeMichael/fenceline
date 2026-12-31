import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Header } from '@/components/Header'
import { A_DAY, listKeys } from '@/lib/api-key'
import { requireCan } from '@/lib/auth'
import { Keys } from './Keys'

export const metadata: Metadata = { title: 'Connect another system, Fenceline' }

const ASK = [
  ['/api/v1/incidents', 'Fenceline’s own incidents', 'state, kind, open=true, before, limit'],
  ['/api/v1/events', 'Real past events', 'state, lga, kind, group, from, to, before, limit'],
]

export default async function ConnectPage() {
  const user = await requireCan('keys')
  const asked = await headers()
  const site = `${asked.get('x-forwarded-proto') ?? 'http'}://${asked.get('host')}`
  return (
    <>
      <Header user={user} here="/connect" />
      <main className="grid grid-cols-[minmax(0,1fr)] gap-10 px-4 pb-10 sm:px-6 lg:grid-cols-2">
        <section>
          <h1 className="text-2xl font-semibold">Connect another system</h1>
          <p className="text-quiet">A key lets another program read from Fenceline. It can’t change anything.</p>
          <Keys keys={[...(await listKeys())]} aDay={A_DAY} />
        </section>
        <section>
          <h2 className="text-2xl font-semibold">How to ask</h2>
          <pre className="mt-3 overflow-x-auto rounded-md bg-ink p-4 text-sm text-ground"><code>{`curl -H "Authorization: Bearer $FENCELINE_KEY" \\\n  "${site}/api/v1/events?state=BO&from=2024-01-01&limit=2"`}</code></pre>
          <dl className="mt-5 grid gap-4">
            {ASK.map(([path, what, filters]) => (
              <div key={path}><dt><code>{path}</code></dt><dd>{what}. Filters: {filters}.</dd></div>
            ))}
            <div><dt className="font-semibold">Spreadsheet or map</dt><dd>Add <code>format=csv</code> or <code>format=geojson</code>.</dd></div>
            <div><dt className="font-semibold">Next page</dt><dd>Send <code>before</code> with the last <code>id</code> you got. For events, send the day and the id: <code>2024-03-05_12345</code>.</dd></div>
          </dl>
          <p className="mt-5">A <code>side_a</code> or <code>side_b</code> of <code>null</code> means nobody could say who it was. When <code>exact</code> is <code>false</code>, the position is only the middle of the area.</p>
          <p className="mt-2 text-quiet">What members of the public wrote is never sent out.</p>
        </section>
      </main>
    </>
  )
}
