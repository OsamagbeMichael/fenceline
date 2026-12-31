import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { Drones } from './Drones'

export const metadata: Metadata = { title: 'Drones, Fenceline' }

export default async function DronesPage() {
  const user = await requireCan('dispatch')
  return (
    <div data-theme="dark" className="flex min-h-dvh flex-col bg-ground text-ink lg:h-dvh">
      <Header user={user} here="/drones" />
      <Suspense><Drones /></Suspense>
    </div>
  )
}
