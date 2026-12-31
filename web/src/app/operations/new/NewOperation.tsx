'use client'

import { useRouter } from 'next/navigation'
import { planOperationAction } from '../../actions'
import { PlanForm } from '../PlanForm'

export function NewOperation() {
  const router = useRouter()
  return (
    <main className="mx-auto max-w-2xl px-4 pb-8 sm:px-6">
      <h1 className="text-2xl font-semibold">Plan a joint operation</h1>
      <PlanForm button="Ask the agencies" save={async (plan) => { router.push(`/operations/${await planOperationAction(plan)}`); return null }} cancel={() => router.push('/agencies')} />
    </main>
  )
}
