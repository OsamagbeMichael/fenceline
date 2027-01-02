import 'server-only'
import postgres from 'postgres'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is missing. Copy .env.example to .env.')

// Next reloads files while you work. Keeping one connection pool on globalThis stops leaks.
const store = globalThis as unknown as { sql?: postgres.Sql }
export const sql = (store.sql ??= postgres(url, {
  max: 5,
  // A free database sleeps only when nothing is connected to it.
  idle_timeout: process.env.ON_DEMAND === 'true' ? 20 : undefined,
  // Times come back as text, the same on the server and in the browser. Our types promise that.
  types: {
    date: {
      to: 1184,
      from: [1082, 1114, 1184],
      serialize: (value: Date | string) => (value instanceof Date ? value.toISOString() : value),
      parse: (value: string) => new Date(value).toISOString(),
    },
  },
}))
