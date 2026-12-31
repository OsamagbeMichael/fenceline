import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const slowHash = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

/** Stores "salt:hash". The salt makes two people with the same password look different. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await slowHash(password, salt, 32)).toString('hex')}`
}

export async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'hex'))
  return timingSafeEqual(await slowHash(password, salt, 32), hash)
}
