'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { useDisplay } from '@/lib/display'
import type { Alert, Camera, Incident } from '@/lib/types'
import { usePoll } from '@/lib/use-poll'
import { CameraTile, CameraView } from './CameraView'
import { Queue } from './Queue'
import { ShiftBox } from './ShiftBox'
import type { ShiftState } from './ShiftBox'

export type DeskData = { alerts: Alert[]; total: number; incidents: Incident[] }

export function Desk({ cameras, state, posts }: { cameras: Camera[]; state: ShiftState; posts: { id: number; name: string }[] }) {
  const router = useRouter()
  const search = useSearchParams()
  const chosen = search.get('camera')
  const story = search.get('story') === '1' // practice: only the guard's camera, from the start
  const main = cameras.find((c) => c.id === chosen) ?? cameras[0]
  const { lowData } = useDisplay()
  const { data, lost, refresh } = usePoll<DeskData | null>('/api/desk', null, lowData ? 8000 : 1500)

  // Shows the number waiting on the browser tab, for when the operator is looking elsewhere.
  useEffect(() => {
    document.title = `${data?.total ? `(${data.total}) ` : ''}Cameras, Fenceline`
  }, [data?.total])

  return (
    <main className="grid gap-6 px-4 pb-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div>
        {story && (
          <p className="mb-4 text-lg">
            This worker plays the guard. After 9 seconds the picture freezes, as if they fell asleep. The alarm sounds about 35 seconds later. Don’t answer it, and see who is called.
          </p>
        )}
        <CameraView key={main.id} camera={main} fromStart={story} />
        {!story && cameras.length > 1 && (
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {cameras.filter((c) => c !== main).map((c) => (
              <CameraTile key={c.id} camera={c} onOpen={() => router.replace(`/desk?camera=${c.id}`, { scroll: false })} />
            ))}
          </div>
        )}
      </div>
      <div className="grid content-start gap-6">
        <ShiftBox first={state} posts={posts} />
        <Queue data={data} lost={lost} refresh={refresh} />
      </div>
    </main>
  )
}
