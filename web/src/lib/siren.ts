'use client'

/** A two-tone alarm made in the browser, so there is no sound file that can fail to load. */
let audio: AudioContext | null = null
const context = () => (audio ??= new AudioContext())

/** Browsers block sound until the person has touched the page once. */
export async function allowSound(): Promise<boolean> {
  if (context().state === 'suspended') await Promise.race([context().resume(), new Promise((r) => setTimeout(r, 300))])
  return context().state === 'running'
}

export function siren(loud: boolean): () => void {
  const ctx = context()
  const [tone, volume] = [ctx.createOscillator(), ctx.createGain()]
  tone.type = loud ? 'square' : 'triangle'
  volume.gain.value = loud ? 0.5 : 0.2
  tone.connect(volume).connect(ctx.destination)
  tone.start()
  let high = false
  const swap = () => { high = !high; tone.frequency.setValueAtTime(high ? 960 : 720, ctx.currentTime) }
  swap()
  const timer = setInterval(swap, loud ? 250 : 500)
  return () => { clearInterval(timer); tone.stop(); volume.disconnect() }
}
