import type { Metadata } from 'next'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { NewOperation } from './NewOperation'

export const metadata: Metadata = { title: 'Plan an operation, Fenceline' }

export default async function NewOperationPage() {
  const user = await requireCan('operate')
  return (
    <>
      <Header user={user} here="/agencies" />
      <NewOperation />
    </>
  )
}
