import type { Metadata } from 'next'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { can } from '@/lib/permissions'
import { Agencies } from './Agencies'

export const metadata: Metadata = { title: 'Agencies, Fenceline' }

export default async function AgenciesPage() {
  const user = await requireCan('view')
  return (
    <>
      <Header user={user} here="/agencies" />
      <Agencies mayAsk={can(user.role, 'support')} mayPlan={can(user.role, 'operate')} />
    </>
  )
}
