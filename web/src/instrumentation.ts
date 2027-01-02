/** Next runs this once when the server starts, before any page is opened. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.ON_DEMAND === 'true') return
  const { startTimer } = await import('./lib/cover')
  startTimer()
}
