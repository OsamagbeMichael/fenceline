import type { Metadata } from 'next'
import { Suspense } from 'react'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { Command } from './Command'

export const metadata: Metadata = { title: 'Incidents, Fenceline' }

export default async function CommandPage() {
  const user = await requireCan('view')
  return (
    <>
      <Header user={user} here="/command" />
      <Suspense><Command role={user.role} /></Suspense>
    </>
  )
}
