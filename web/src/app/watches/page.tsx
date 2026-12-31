import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { lgas, STATES } from '@/lib/places'
import { Watches } from './Watches'

export const metadata: Metadata = { title: 'Watches, Fenceline' }

export default async function WatchesPage() {
  const user = await requireCan('view')
  const states = STATES().map(({ code, name }) => ({ code, name, lgas: lgas(code).toSorted() })).sort((a, b) => a.name.localeCompare(b.name))
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <Header user={user} here="/watches" />
      <Suspense><Watches states={states} /></Suspense>
    </div>
  )
}
