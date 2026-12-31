'use client'

import { useEffect } from 'react'
import { type Display, setDisplay, speak, useDisplay } from '@/lib/display'
import { Menu } from './Menu'

const CHOICES: [keyof Display, string][] = [
  ['voice', 'Read alerts aloud'],
  ['lowData', 'Use less data'],
  ['large', 'Large text for a big screen'],
]

export function DisplayMenu() {
  const display = useDisplay()
  useEffect(() => {
    document.documentElement.toggleAttribute('data-large', display.large)
  }, [display.large])

  return (
    <Menu label="Display" className="button button-plain">
      {CHOICES.map(([key, label]) => (
        <label key={key} className="flex min-h-11 cursor-pointer items-center gap-3 rounded px-2 hover:bg-raised">
          <input
            type="checkbox" checked={display[key]} className="size-5 accent-hazard"
            onChange={(e) => {
              setDisplay({ [key]: e.target.checked })
              if (key === 'voice' && e.target.checked) speak('Alerts will be read aloud.')
            }}
          />
          {label}
        </label>
      ))}
    </Menu>
  )
}
