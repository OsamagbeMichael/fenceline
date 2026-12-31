import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { STATES } from '@/lib/places'
import { isPractice } from '@/lib/practice'
import { MapDesk } from './MapDesk'

export const metadata: Metadata = { title: 'Map, Fenceline' }

export default async function MapPage() {
  const user = await requireCan('view')
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <Header user={user} here="/map" />
      <Suspense><MapDesk practice={isPractice()} role={user.role} states={STATES()} /></Suspense>
    </div>
  )
}
