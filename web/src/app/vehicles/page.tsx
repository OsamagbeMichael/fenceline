import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { STATES } from '@/lib/places'
import { Vehicles } from './Vehicles'

export const metadata: Metadata = { title: 'Vehicles, Fenceline' }

export default async function VehiclesPage() {
  const user = await requireCan('view')
  return (
    <>
      <Header user={user} here="/vehicles" />
      <Suspense><Vehicles role={user.role} states={STATES().map(({ code, name }) => ({ code, name }))} /></Suspense>
    </>
  )
}
