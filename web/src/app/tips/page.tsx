import type { Metadata } from 'next'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { STATES } from '@/lib/places'
import { Tips } from './Tips'

export const metadata: Metadata = { title: 'Reports, Fenceline' }

export default async function TipsPage() {
  const user = await requireCan('tips')
  return (
    <>
      <Header user={user} here="/tips" />
      <Tips states={STATES().map(({ code, name }) => ({ code, name }))} />
    </>
  )
}
