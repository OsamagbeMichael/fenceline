import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { myShift } from '@/lib/cover'
import { listPlaces, patrolNow } from '@/lib/guard'
import { listCameras } from '@/lib/incidents'
import { Desk } from './Desk'

export const metadata: Metadata = { title: 'Cameras, Fenceline' }

export default async function DeskPage() {
  const user = await requireCan('watch')
  const cameras = (await listCameras()).filter((c) => !c.practice)
  const [shift, places] = await Promise.all([myShift(user.id), listPlaces()])
  const posts = places.filter((p) => p.kind === 'post').map(({ id, name }) => ({ id, name }))
  return (
    <div data-theme="dark" className="min-h-dvh bg-ground text-ink">
      <Header user={user} here="/desk" />
      <Suspense><Desk cameras={cameras} posts={posts} state={{ shift, patrol: shift && await patrolNow() }} /></Suspense>
    </div>
  )
}
