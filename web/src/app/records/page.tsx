import type { Metadata } from 'next'
import Link from 'next/link'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { sql } from '@/lib/db'
import { logText } from '@/lib/describe'
import { type Action, ACTIONS, can, ROLE_NAMES, ROLES } from '@/lib/permissions'

export const metadata: Metadata = { title: 'Records, Fenceline' }

type Row = { id: number; name: string; action: string; detail: string | null; at: string; reference: string | null; incidentId: number | null; operation: string | null; operationId: number | null; late: boolean }

export default async function RecordsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireCan('view')
  const show = Math.min(500, Math.max(15, Number((await searchParams).show) || 15))
  const rows = await sql<Row[]>`
    SELECT l.id, u.name, l.action, l.detail, coalesce(l.done_at, l.at) AS at, i.reference, i.id AS "incidentId", o.name AS operation, o.id AS "operationId",
           (l.done_at IS NOT NULL AND l.at - l.done_at > interval '1 minute') AS late
    FROM audit_log l JOIN users u ON u.id = l.user_id LEFT JOIN incidents i ON i.id = l.incident_id LEFT JOIN operations o ON o.id = l.operation_id
    ORDER BY l.id DESC LIMIT ${show + 1}`
  return (
    <>
      <Header user={user} here="/records" />
      <main className="grid grid-cols-[minmax(0,1fr)] gap-8 px-4 pb-8 sm:px-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section>
          <h1 className="text-2xl font-semibold">What people did</h1>
          <p className="text-quiet">The database refuses any change to these lines, even from us.</p>
          <ol className="mt-3">
            {rows.slice(0, show).map((r) => (
              <li key={r.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-1.5">
                <time dateTime={r.at} className="text-quiet tabular-nums">
                  {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' })}
                </time>
                <span>
                  {r.name} {logText(r)}
                  {r.reference && <>, <Link href={`/command?incident=${r.incidentId}`} className="underline tabular-nums">{r.reference}</Link></>}
                  {r.operation && <>, <Link href={`/operations/${r.operationId}`} className="underline">{r.operation}</Link></>}
                  {r.late && <span className="text-quiet">, sent later without signal</span>}
                </span>
              </li>
            ))}
          </ol>
          {rows.length > show && <Link href={`/records?show=${show + 50}`} scroll={false} className="button button-plain mt-3">Show more</Link>}
        </section>
        <section>
          <h2 className="text-2xl font-semibold">Who may do what</h2>
          <p className="text-quiet">Read from the same list the server checks.</p>
          <div className="relative mt-3 overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr><th className="py-1.5 pr-4"><span className="sr-only">Action</span></th>{ROLES.map((r) => <th key={r} scope="col" className="px-1.5 text-center text-sm font-semibold">{ROLE_NAMES[r]}</th>)}</tr></thead>
              <tbody>
                {(Object.keys(ACTIONS) as Action[]).map((a) => (
                  <tr key={a} className="odd:bg-panel">
                    <th scope="row" className="px-2 py-1.5 font-normal">{ACTIONS[a]}</th>
                    {ROLES.map((r) => <td key={r} className="text-center">{can(r, a) ? <span aria-label="Yes">✓</span> : <span className="sr-only">No</span>}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  )
}
