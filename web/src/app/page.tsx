import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Picture } from '@/components/Picture'
import { currentUser, HOME } from '@/lib/auth'
import { demoSignIn } from './actions'
import { GuardDemo } from '@/components/GuardDemo'
import { SignInForm } from './SignInForm'

const DESKS = [
  ['operator', 'Operator, checks the cameras'],
  ['commander', 'Commander, sends help'],
  ['officer', 'Officer, on a phone in the field'],
  ['commissioner', 'Commissioner, sees every state'],
  ['analyst', 'Analyst, studies patterns'],
] as const

export default async function Home() {
  const user = await currentUser()
  if (user) redirect(HOME[user.role])
  const demo = process.env.DEMO_LOGIN === 'true'

  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl content-center gap-8 px-4 py-8 lg:grid-cols-[1.4fr_1fr] lg:items-center lg:gap-12">
      <Picture
        src="/warehouse.jpg"
        alt="A worker steps over the hazard tape on a warehouse floor. The marked zone is outlined."
        box={[0.381, 0.169, 0.499, 0.79]}
        zone={[[0.5, 0.49], [0.98, 0.76], [0.72, 0.99], [0.23, 0.98]]}
      />
      <div>
        <h1 className="text-4xl font-semibold">Fenceline</h1>
        <p className="mt-3 text-lg text-quiet">
          A camera spots someone entering a zone. A person checks the alert. The nearest unit goes.
        </p>
        {demo ? (
          <>
            <form action={demoSignIn} className="mt-8">
              <input type="hidden" name="go" value="exercise" />
              <button name="role" value="commander" className="button button-main w-full">Watch a full exercise</button>
            </form>
            <GuardDemo className="mt-3" />
            <form action={demoSignIn} className="mt-3">
              <input type="hidden" name="go" value="drones" />
              <button name="role" value="commander" className="button button-plain w-full">Send a drone to look</button>
            </form>
            <form action={demoSignIn} className="mt-3 flex gap-3">
              <select name="role" aria-label="Role" className="field min-w-0">
                {DESKS.map(([role, text]) => <option key={role} value={role}>{text}</option>)}
              </select>
              <button className="button button-plain">Open as this role</button>
            </form>
            <details className="mt-6">
              <summary className="cursor-pointer py-2 text-quiet">Sign in with a password</summary>
              <SignInForm />
            </details>
          </>
        ) : (
          <div className="mt-6"><SignInForm /></div>
        )}
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/report" className="underline">Report something you saw</Link>
          <Link href="/how" className="underline">How it works, and where it fails</Link>
        </p>
        <p className="mt-6 text-sm text-quiet">
          {demo && 'Every open incident, unit and vehicle here is invented for practice. Past events are real. '}
          {process.env.NIGHTLY_RESET === 'true' && 'Visitors share this practice site, so you may see each other’s changes. It starts fresh every night at 03:00 UTC. Please don’t type real names or details. '}
          Footage:{' '}
          <a className="underline" href="https://github.com/intel-iot-devkit/sample-videos">Intel sample videos</a>,{' '}
          <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>, resized.
        </p>
      </div>
    </main>
  )
}
