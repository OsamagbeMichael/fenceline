/** The site is in practice mode: one-click sign-in, invented data, and nobody's real position is kept. */
export const isPractice = () => process.env.DEMO_LOGIN === 'true'
/** The invented place used by the 3D exercise and by anyone who shares "their position" in practice mode. */
export const PRACTICE_SITE = { lat: 8.98, lng: 7.2 }
