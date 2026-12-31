'use client'

import { useActionState } from 'react'
import { signIn } from './actions'

const field = 'mt-1 block min-h-11 w-full rounded-md border border-quiet bg-panel px-3'

export function SignInForm() {
  const [error, action, busy] = useActionState(signIn, null)
  return (
    <form action={action} className="mt-2 grid gap-4">
      <label>Email<input name="email" type="email" autoComplete="username" required className={field} /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required className={field} /></label>
      {error && <p role="alert" className="text-alarm">{error}</p>}
      <button disabled={busy} className="button button-plain">Sign in</button>
    </form>
  )
}
