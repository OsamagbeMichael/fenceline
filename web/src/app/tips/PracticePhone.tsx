'use client'

import { useState } from 'react'
import { messageAction, phoneAction } from '../actions'

type Way = 'phone' | 'sms' | 'whatsapp'
const WAYS: [Way, string][] = [['phone', 'Menu'], ['sms', 'SMS'], ['whatsapp', 'WhatsApp']]

const newPhone = () => crypto.randomUUID()
type Line = { mine: boolean; text: string }
type Props = { phone: string; change: () => void; refresh: () => Promise<void> }

/** One practice phone, three ways to report. Each uses the same code a real line would call. */
export function PracticePhone({ refresh }: { refresh: () => Promise<void> }) {
  const [way, setWay] = useState<Way>('phone')
  const [phone, setPhone] = useState(newPhone) // which pretend phone this is, so two callers can be told apart
  return (
    <section aria-labelledby="phone">
      <h2 id="phone" className="text-xl font-semibold">Report from any phone</h2>
      <p className="text-quiet">Practice only. No real line is connected.</p>
      <div className="mt-3 flex rounded-md bg-raised p-1" role="group" aria-label="How to report">
        {WAYS.map(([w, label]) => (
          <button key={w} aria-pressed={way === w} onClick={() => setWay(w)} className="min-h-11 grow cursor-pointer rounded font-semibold text-quiet aria-pressed:bg-ground aria-pressed:text-ink">{label}</button>
        ))}
      </div>
      <div className="mt-3 rounded-3xl bg-ink p-4 text-ground">
        {way === 'phone' ? <Menu phone={phone} change={() => setPhone(newPhone())} refresh={refresh} />
          : <Chat key={way} way={way} phone={phone} change={() => setPhone(newPhone())} refresh={refresh} />}
      </div>
    </section>
  )
}

function Menu({ phone, change, refresh }: Props) {
  const [typed, setTyped] = useState('')
  const [screen, setScreen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const over = screen?.startsWith('END')

  async function send(next: string) {
    setBusy(true)
    try {
      const reply = await phoneAction(next, phone)
      setTyped(next)
      setScreen(reply)
      if (reply.startsWith('END')) await refresh()
    } catch {
      setScreen('END Connection problem. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="min-h-72 rounded-lg bg-[#c9d6a8] p-4 font-semibold whitespace-pre-line text-[#1b1d1a]" aria-live="polite">
        {screen ? screen.slice(4) : 'Works with no internet.'}
        {screen && !over && (
          <form className="mt-3 flex gap-2" onSubmit={(e) => {
            e.preventDefault()
            const answer = String(new FormData(e.currentTarget).get('answer')).replaceAll('*', ' ').trim()
            if (!answer) return
            e.currentTarget.reset()
            send(typed ? `${typed}*${answer}` : answer)
          }}>
            <input name="answer" aria-label="Your answer" autoComplete="off" autoFocus maxLength={160} className="min-h-11 w-full min-w-0 rounded border-2 border-[#1b1d1a] bg-transparent px-2" />
            <button disabled={busy} className="min-h-11 cursor-pointer rounded bg-[#1b1d1a] px-3 text-white">Send</button>
          </form>
        )}
      </div>
      {!screen && <button disabled={busy} onClick={() => send('')} className="button button-main mt-3 w-full">Start a report</button>}
      {over && <Again same={() => send('')} other={() => { change(); send('') }} />}
    </>
  )
}

function Chat({ way, phone, change, refresh }: Props & { way: 'sms' | 'whatsapp' }) {
  const [lines, setLines] = useState<Line[]>([])
  const [said, setSaid] = useState<string[]>([])
  const [shared, setShared] = useState(false)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function send(text: string | null) {
    if (busy) return
    setBusy(true)
    const before = lines
    const [messages, place] = [text ? [...said, text] : said, shared || text === null]
    setLines([...before, { mine: true, text: text ?? 'Shared a position (invented)' }])
    try {
      const reply = await messageAction(way, messages, place, phone)
      setLines((l) => [...l, { mine: false, text: reply.text }])
      setSaid(messages)
      setShared(place)
      setDone(reply.done)
      if (reply.done) await refresh()
    } catch {
      setLines([...before, { mine: false, text: 'That didn’t send. Try again.' }])
    } finally {
      setBusy(false)
    }
  }
  const restart = () => { setLines([]); setSaid([]); setShared(false); setDone(false) }

  return (
    <div className="flex min-h-72 flex-col rounded-lg bg-white p-3 text-[#1b1d1a]">
      <ol className="flex grow flex-col gap-2" aria-live="polite">
        {lines.length === 0 && <li className="text-[#5b5f58]">Say what is happening and which state you are in.</li>}
        {lines.map((l, i) => (
          <li key={i} className={`max-w-[85%] rounded-lg px-3 py-2 wrap-anywhere ${l.mine ? 'self-end bg-[#1b4b59] text-white' : 'self-start bg-[#e9eeee]'}`}>{l.text}</li>
        ))}
      </ol>
      {done ? <Again same={restart} other={() => { change(); restart() }} /> : (
        <form className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2" onSubmit={(e) => {
          e.preventDefault()
          const text = String(new FormData(e.currentTarget).get('text')).trim()
          if (!text || busy) return
          e.currentTarget.reset()
          send(text)
        }}>
          <input name="text" aria-label="Message" autoComplete="off" maxLength={500} className="min-h-11 min-w-0 rounded-md border border-[#5b5f58] px-3" />
          <button disabled={busy} className="button bg-[#1b1d1a] text-white">Send</button>
          {way === 'whatsapp' && !shared && <button type="button" disabled={busy} onClick={() => send(null)} className="button col-span-2 bg-[#e9eeee] text-[#1b1d1a]">Share my position</button>}
        </form>
      )}
    </div>
  )
}

/** The same phone reporting twice counts once. Another phone makes an incident more certain. */
function Again({ same, other }: { same: () => void; other: () => void }) {
  return (
    <div className="mt-3 grid gap-2">
      <button onClick={other} className="button button-main">Report from another phone</button>
      <button onClick={same} className="button bg-[#e9eeee] text-[#1b1d1a]">Report again from this phone</button>
    </div>
  )
}
