import { createHmac } from 'node:crypto'

/** A one-minute pass to open the camera stream. detector/fenceline/passes.py checks it. */
export function makePass(secret: string, now = Date.now()): string {
  const expiry = String(Math.floor(now / 1000) + 60)
  return `${expiry}.${createHmac('sha256', secret).update(expiry).digest('hex')}`
}
