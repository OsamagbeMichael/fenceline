'use client'

import { speak } from '@/lib/display'

export function ReadAloud({ text }: { text: string }) {
  return (
    <div className="mt-5 flex gap-3 print:hidden">
      <button onClick={() => speak(text)} className="button button-main">Read aloud</button>
      <button onClick={() => window.print()} className="button button-plain">Print</button>
    </div>
  )
}
