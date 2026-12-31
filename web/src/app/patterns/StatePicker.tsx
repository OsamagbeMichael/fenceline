'use client'

import { useRouter } from 'next/navigation'

export function StatePicker({ states, state }: { states: { code: string; name: string }[]; state: string | null }) {
  const router = useRouter()
  return (
    <select aria-label="State" value={state ?? ''} onChange={(e) => router.push(e.target.value ? `/patterns?state=${e.target.value}` : '/patterns')} className="field w-auto">
      <option value="">All of Nigeria</option>
      {states.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
    </select>
  )
}
