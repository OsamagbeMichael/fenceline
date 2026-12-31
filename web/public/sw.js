// Lets the officer's page open with no signal. It keeps that page and its code, and nothing else:
// no pictures, no incident lists from other pages.
const NAME = 'fenceline-unit-1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== location.origin) return
  const page = request.mode === 'navigate' && url.pathname === '/unit'
  const code = url.pathname.startsWith('/_next/static/')
  if (!page && !code) return
  event.respondWith(
    (async () => {
      const store = await caches.open(NAME)
      if (code) {
        const kept = await store.match(request) // the file name changes whenever the code does
        if (kept) return kept
      }
      try {
        const fresh = await fetch(request)
        if (fresh.ok && !fresh.redirected) store.put(request, fresh.clone())
        if (page && fresh.redirected) await caches.delete(NAME) // signed out
        return fresh
      } catch (error) {
        const kept = await store.match(request)
        if (kept) return kept
        throw error
      }
    })(),
  )
})
