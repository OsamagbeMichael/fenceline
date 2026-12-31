import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { listPlaces } from '@/lib/guard'
import { listCameras } from '@/lib/incidents'
import { Places } from './Places'

export const metadata: Metadata = { title: 'Posts and patrol, Fenceline' }

export default async function PlacesPage() {
  const user = await requireCan('cover')
  const [cameras, places] = await Promise.all([listCameras(), listPlaces()])
  return (
    <>
      <Header user={user} here="/cover" />
      <main className="px-4 pb-10 sm:px-6">
        <p><Link href="/cover" className="inline-flex min-h-11 items-center underline">Night cover</Link></p>
        <h1 className="text-2xl font-semibold">Posts and patrol</h1>
        <Suspense><Places cameras={cameras.filter((c) => !c.practice)} places={[...places]} /></Suspense>
      </main>
    </>
  )
}
