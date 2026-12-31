'use client'

import { useEffect, useRef } from 'react'

/** A button that opens a small panel. It closes on Escape, on a click outside, and when a link in it is chosen. */
export function Menu({ label, className, children }: { label: string; className: string; children: React.ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: Event) => {
      const target = e.target as Element
      const outside = e.type === 'pointerdown' && !menu.current?.contains(target)
      const chose = e.type === 'click' && menu.current?.contains(target) && target.closest('a')
      if (outside || chose || (e as KeyboardEvent).key === 'Escape') menu.current?.removeAttribute('open')
    }
    const events = ['pointerdown', 'click', 'keydown'] as const
    events.forEach((name) => document.addEventListener(name, close))
    return () => events.forEach((name) => document.removeEventListener(name, close))
  }, [])
  return (
    <details ref={menu} className="relative">
      <summary className={`${className} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>{label}</summary>
      <div className="absolute right-0 z-40 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-panel p-2 text-ink shadow-xl">{children}</div>
    </details>
  )
}
