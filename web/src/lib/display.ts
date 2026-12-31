'use client'

import { useSyncExternalStore } from 'react'

/** Choices each person makes for their own screen. Kept in this browser only. */
export type Display = { voice: boolean; lowData: boolean; large: boolean }
const OFF: Display = { voice: false, lowData: false, large: false }
const KEY = 'fenceline-display'
let current: Display | null = null
const listeners = new Set<() => void>()

function read(): Display {
  if (!current) {
    try {
      current = { ...OFF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    } catch {
      current = OFF
    }
  }
  return current!
}

export function setDisplay(change: Partial<Display>) {
  current = { ...read(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch { /* a private window: the choice lasts until the page closes */ }
  if (change.voice === false) speechSynthesis?.cancel()
  listeners.forEach((l) => l())
}

export function useDisplay(): Display {
  return useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), read, () => OFF)
}

/** Reads a sentence aloud with the voice built into the browser. */
export function speak(text: string) {
  if (typeof speechSynthesis === 'undefined') return
  speechSynthesis.cancel()
  const line = new SpeechSynthesisUtterance(text)
  line.lang = 'en-GB'
  line.rate = 0.96
  speechSynthesis.speak(line)
}
