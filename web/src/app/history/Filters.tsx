'use client'

import { useRouter } from 'next/navigation'
import { EVENT_KIND_TEXT, EVENT_KINDS } from '@/lib/history-text'
import type { Filter } from '@/lib/history'

type Props = { filter: Filter; states: { code: string; name: string }[]; lgas: string[]; groups: string[]; first: string; last: string }

/** Each choice changes the address straight away, so any view can be shared. */
export function Filters({ filter, states, lgas, groups, first, last }: Props) {
  const router = useRouter()
  const set = (change: Filter) => {
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...filter, ...change })) if (value) next.set(key, value)
    router.push(`/history?${next}`, { scroll: false })
  }
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" role="group" aria-label="Filters">
      <Choice label="State" value={filter.state} every="All of Nigeria" options={states.map((s) => [s.code, s.name])} change={(state) => set({ state, lga: undefined })} />
      <Choice label="Local government area" value={filter.lga} every="All areas" disabled={!filter.state} options={lgas.map((l) => [l, l])} change={(lga) => set({ lga })} />
      <Choice label="Type" value={filter.kind} every="Every type" options={EVENT_KINDS.map((k) => [k, EVENT_KIND_TEXT[k]])} change={(kind) => set({ kind: kind as Filter['kind'] })} />
      <Choice label="Group" value={filter.group} every="Any group" options={groups.map((g) => [g, g])} change={(group) => set({ group })} />
      {([['from', 'From'], ['to', 'To']] as const).map(([key, label]) => (
        <label key={`${key}${filter[key]}`} className="grid gap-1 text-sm">{label}
          <input type="date" min={first} max={last} defaultValue={filter[key]} onChange={(e) => { if (!e.target.value || e.target.value >= first) set({ [key]: e.target.value || undefined }) }} className="field text-base" />
        </label>
      ))}
    </div>
  )
}

function Choice({ label, value, every, options, disabled, change }: {
  label: string; value?: string; every: string; options: [string, string][]; disabled?: boolean; change: (v?: string) => void
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm">{label}
      <select value={value ?? ''} disabled={disabled} onChange={(e) => change(e.target.value || undefined)} className="field text-base disabled:opacity-50">
        <option value="">{every}</option>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )
}
