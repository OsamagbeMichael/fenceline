/**
 * True on a free host that sleeps when nobody is using it (Vercel, Neon, Railway).
 * There is no timer there, so night cover looks whenever an open page asks.
 */
export const onDemand = () => process.env.ON_DEMAND === 'true'
