/* Field purchasing app shell. API responses are never cached here. */
const CACHE = 'purchase-field-shell-v1'
const SHELL = '/purchasing/offline'
const ASSET_PREFIXES = ['/assets/', '/offline-icon-', '/favicon.svg', '/offline.webmanifest']

function isAsset(pathname) {
  return ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

async function cacheShell() {
  const response = await fetch(SHELL, { redirect: 'manual', credentials: 'same-origin' })
  if (response.ok && !response.redirected && new URL(response.url).pathname === SHELL) {
    const cache = await caches.open(CACHE)
    await cache.put(SHELL, response.clone())
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    cacheShell()
      .catch(() => undefined)
      .finally(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      await Promise.all(
        keys
          .filter((key) => key.startsWith('purchase-field-shell-') && key !== CACHE)
          .map((key) => caches.delete(key))
      )
      await self.clients.claim()
    })
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'CACHE_SHELL') {
    event.waitUntil(cacheShell().catch(() => undefined))
    return
  }

  if (event.data?.type !== 'CACHE_URLS') return

  const urls = (event.data.urls || []).filter((url) => {
    try {
      const parsed = new URL(url, self.location.origin)
      return parsed.origin === self.location.origin && isAsset(parsed.pathname)
    } catch {
      return false
    }
  })

  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(urls.map((url) => cache.add(url).catch(() => undefined))))
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  if (url.pathname === SHELL && request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && !response.redirected && new URL(response.url).pathname === SHELL) {
            const cache = await caches.open(CACHE)
            await cache.put(SHELL, response.clone())
          }
          return response
        })
        .catch(async () => (await caches.match(SHELL)) || Response.error())
    )
    return
  }

  if (!isAsset(url.pathname)) return

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE)
            await cache.put(request, response.clone())
          }
          return response
        })
    )
  )
})
