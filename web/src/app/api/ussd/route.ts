import { createHash, timingSafeEqual } from 'node:crypto'
import { phoneMenu } from '@/lib/phone-menu'
import { STATES } from '@/lib/places'
import { isPractice } from '@/lib/practice'
import { saveTip } from '@/lib/reports'

const hash = (s: string) => createHash('sha256').update(s).digest()

/**
 * A phone company (such as Africa's Talking) calls this each time someone answers on *123#.
 * Only they know the key. With no USSD_KEY set, the line is off.
 */
export async function POST(request: Request) {
  const key = process.env.USSD_KEY
  const given = new URL(request.url).searchParams.get('key') ?? ''
  if (!key || !timingSafeEqual(hash(given), hash(key))) return new Response(null, { status: 401 })
  const form = await request.formData().catch(() => null)
  const typed = form?.get('text')
  if (typeof typed !== 'string' || typed.length > 1500) return new Response(null, { status: 400 })
  const reply = phoneMenu(typed, STATES())
  const text = reply.report
    ? `END Thank you. Your code is ${await saveTip({ ...reply.report, channel: 'phone', sender: String(form!.get('phoneNumber') ?? '') || undefined, practice: isPractice() })}. If you are in danger, call 112.`
    : reply.text
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
