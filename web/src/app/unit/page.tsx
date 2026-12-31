import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { Header } from '@/components/Header'
import { currentUser, HOME } from '@/lib/auth'
import { UnitPhone } from './UnitPhone'

export const metadata: Metadata = { title: 'My unit, Fenceline' }

export default async function UnitPage() {
  const user = await currentUser()
  if (!user) redirect('/')
  if (user.role !== 'officer') redirect(HOME[user.role])
  return (
    <>
      <Header user={user} here="/unit" />
      <UnitPhone userId={user.id} />
    </>
  )
}
