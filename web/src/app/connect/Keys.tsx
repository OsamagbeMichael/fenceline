'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { ApiKey } from '@/lib/api-key'
import { useAct } from '@/lib/use-act'
import { makeKeyAction, revokeKeyAction } from '../actions'

export function Keys({ keys, aDay }: { keys: ApiKey[]; aDay: number }) {
  const router = useRouter()
  const { act, busy, error } = useAct()
  const [made, setMade] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const until = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' })

  return (
    <>
      <form className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3" onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        act(async () => {
          setProblem(null)
          const key = await makeKeyAction(String(new FormData(form).get('name')))
          if (!key) return setProblem('There are already 5 keys. Stop one first.')
          setMade(key)
          setCopied(false)
          form.reset()
          router.refresh()
        })
      }}>
        <label className="grid gap-1">What will use it
          <input name="name" required maxLength={60} className="field" />
        </label>
        <button disabled={busy} className="button button-main">Make key</button>
      </form>
      {(error ?? problem) && <p role="alert" className="mt-3 text-alarm">{error ?? problem}</p>}
      {made && (
        <div role="status" className="mt-4 rounded-md bg-panel p-4">
          <p className="font-semibold">Copy it now. We can’t show it again.</p>
          <code className="mt-2 block text-sm break-all select-all">{made}</code>
          <button onClick={() => navigator.clipboard.writeText(made).then(() => setCopied(true)).catch(() => setProblem('Copying was blocked. Select the key and copy it.'))} className="button button-plain mt-3 min-w-28">{copied ? 'Copied' : 'Copy key'}</button>
        </div>
      )}
      <ul className="mt-6 grid gap-1">
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-4 py-2">
            <span className="min-w-0"><span className="block truncate font-semibold">{k.name}</span><span className="text-quiet">Works until {until(k.expiresAt)}. {k.used} of {aDay} requests used today</span></span>
            <button disabled={busy} onClick={() => { if (confirm(`Stop “${k.name}”? Anything using this key loses access at once.`)) act(async () => { await revokeKeyAction(k.id); setMade(null); router.refresh() }) }} className="button button-plain">Stop key</button>
          </li>
        ))}
      </ul>
    </>
  )
}
