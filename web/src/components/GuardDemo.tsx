import { demoSignIn } from '@/app/actions'

/** Practice only: one press opens the guard's screen with the shift started and the clip at its beginning. */
export function GuardDemo({ className = '' }: { className?: string }) {
  return (
    <form action={demoSignIn} className={className}>
      <input type="hidden" name="go" value="guard" />
      <button name="role" value="operator" className="button button-plain w-full">Watch a guard fall asleep</button>
    </form>
  )
}
