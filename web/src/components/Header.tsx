import Link from 'next/link'
import { signOut } from '@/app/actions'
import { type Action, can } from '@/lib/permissions'
import { isPractice } from '@/lib/practice'
import type { User } from '@/lib/types'
import { Alarm } from './Alarm'
import { DisplayMenu } from './DisplayMenu'
import { Menu } from './Menu'
import { FeedRunner } from './PracticeFeed'
import { WatchCount } from './WatchCount'

type Page = [string, string, Action]
const PAGES: Page[] = [
  ['/exercise', 'Exercise', 'dispatch'],
  ['/desk', 'Cameras', 'watch'],
  ['/cover', 'Night cover', 'cover'],
  ['/drones', 'Drones', 'dispatch'],
  ['/command', 'Incidents', 'view'],
  ['/map', 'Map', 'view'],
  ['/tips', 'Reports', 'tips'],
  ['/watches', 'Watches', 'view'],
  ['/history', 'History', 'view'],
]
const MORE: Page[] = [
  ['/patterns', 'Patterns', 'view'],
  ['/vehicles', 'Vehicles', 'view'],
  ['/agencies', 'Agencies', 'view'],
  ['/records', 'Records', 'view'],
  ['/connect', 'Connect another system', 'keys'],
]
const LINK = 'flex min-h-11 shrink-0 whitespace-nowrap items-center rounded-md px-3 text-quiet hover:text-ink aria-[current]:text-ink aria-[current]:underline aria-[current]:decoration-hazard aria-[current]:decoration-3 aria-[current]:underline-offset-8'

export function Header({ user, here }: { user: User; here: string }) {
  const allowed = (pages: Page[]) => pages.filter(([, , needs]) => can(user.role, needs))
  const more = allowed(MORE)
  const link = ([href, label]: Page) => (
    <Link key={href} href={href} aria-current={href === here ? 'page' : undefined} className={LINK}>
      {label}{href === '/watches' && <WatchCount />}
    </Link>
  )
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 sm:px-6 print:hidden">
      <p className="text-xl font-semibold">Fenceline</p>
      {allowed(PAGES).length > 0 && (
        <nav aria-label="Pages" className="order-last -mx-3 flex max-w-full overflow-x-auto xl:order-none xl:mx-0">
          {allowed(PAGES).map(link)}
        </nav>
      )}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        {isPractice() && can(user.role, 'clear') && <FeedRunner />}
        {more.length > 0 && (
          <Menu label="More" className={`button button-plain ${more.some(([href]) => href === here) ? 'underline decoration-hazard decoration-3 underline-offset-8' : ''}`}>
            <nav aria-label="More pages">{more.map(link)}</nav>
          </Menu>
        )}
        <DisplayMenu />
        <form action={signOut}>
          <button className="button button-plain" title={`Signed in as ${user.name}`}>Sign out</button>
        </form>
      </div>
      {can(user.role, 'review') && <Alarm practice={isPractice()} />}
    </header>
  )
}
