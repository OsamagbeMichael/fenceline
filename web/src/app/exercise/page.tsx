import type { Metadata } from 'next'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { Exercise } from './Exercise'

export const metadata: Metadata = { title: 'Exercise, Fenceline' }

export default async function ExercisePage() {
  const user = await requireCan('dispatch')
  return (
    <div data-theme="dark" className="flex min-h-dvh flex-col bg-ground text-ink lg:h-dvh">
      <Header user={user} here="/exercise" />
      <Exercise />
    </div>
  )
}
