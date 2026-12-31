'use client'

import type { KeyboardEvent, PointerEvent } from 'react'
import type { Point } from '@/lib/types'

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const STEPS: Record<string, Point> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }
export const START_ZONE: Point[] = [[0.3, 0.45], [0.7, 0.45], [0.7, 0.9], [0.3, 0.9]]

/** The handles for changing a shape drawn on a picture. Put it inside the picture's own positioned box. */
export function Corners({ zone, onChange }: { zone: Point[]; onChange: (zone: Point[]) => void }) {
  const move = (index: number, to: Point) => onChange(zone.map((p, i) => (i === index ? [clamp(to[0]), clamp(to[1])] : p)))

  function drag(index: number, event: PointerEvent<HTMLButtonElement>) {
    const handle = event.currentTarget
    if (!handle.hasPointerCapture(event.pointerId)) return
    const area = handle.offsetParent!.getBoundingClientRect()
    move(index, [(event.clientX - area.left) / area.width, (event.clientY - area.top) / area.height])
  }
  function nudge(index: number, event: KeyboardEvent) {
    const step = STEPS[event.key]
    if (!step) return
    event.preventDefault()
    move(index, [zone[index][0] + step[0], zone[index][1] + step[1]])
  }
  return zone.map(([x, y], i) => (
    <button
      key={i} type="button"
      aria-label={`Zone corner ${i + 1}. Drag, or use the arrow keys.`}
      className="absolute z-10 grid size-11 -translate-1/2 cursor-grab touch-none place-items-center active:cursor-grabbing"
      style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => drag(i, e)}
      onKeyDown={(e) => nudge(i, e)}
    >
      <span className="size-5 rounded-full border-3 border-hazard-ink bg-hazard" />
    </button>
  ))
}
