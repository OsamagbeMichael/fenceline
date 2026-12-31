import type { Metadata } from 'next'
import Link from 'next/link'
import { STATES } from '@/lib/places'
import { isPractice } from '@/lib/practice'
import { ReportForm } from './ReportForm'

export const metadata: Metadata = {
  title: 'Report something, Fenceline',
  robots: { index: false }, // nobody in real danger should find the practice form in a search
}

export const dynamic = 'force-dynamic' // the practice notice depends on this server's settings, not the build's

export default function ReportPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <p><Link href="/" className="text-xl font-semibold">Fenceline</Link></p>
      <h1 className="mt-6 text-3xl font-semibold">Report something you saw</h1>
      <p className="mt-2 text-lg">
        {isPractice() ? 'This is a practice site. Nobody will respond. ' : ''}
        In danger now? Call <a href="tel:112" className="font-semibold underline">112</a>.
      </p>
      <ReportForm practice={isPractice()} states={STATES().map(({ code, name }) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name))} />
    </main>
  )
}
