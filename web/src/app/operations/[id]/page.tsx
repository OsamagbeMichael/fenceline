import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Header } from '@/components/Header'
import { requireCan } from '@/lib/auth'
import { getOperation } from '@/lib/operations'
import { can } from '@/lib/permissions'
import { OperationDesk, type Data } from './OperationDesk'

export const metadata: Metadata = { title: 'Joint operation, Fenceline' }

export default async function OperationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCan('view')
  const id = Number((await params).id)
  const found = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await getOperation(id) : null
  if (!found) notFound()
  return (
    <>
      <Header user={user} here="/agencies" />
      {/* As JSON, so dates arrive as text exactly as they do from the address the page asks later. */}
      <OperationDesk id={id} first={JSON.parse(JSON.stringify(found)) as Data} mayChange={can(user.role, 'operate')} />
    </>
  )
}
