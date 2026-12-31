import { createRoot } from 'react-dom/client'
import './field_base.css'
import './offline.css'
import './capture.css'
import './glass.css'
import OfflineApp from './app'
import { APP_MODE, NATIVE_APP, ONLINE_MODE } from './runtime'
import { applyTheme, resolveInitialTheme } from './theme'

document.documentElement.dataset.appMode = APP_MODE
if (ONLINE_MODE) document.title = 'DSI Purchase Online'
applyTheme(resolveInitialTheme())

function assetUrls() {
  const urls = new Set<string>(['/offline.webmanifest', '/favicon.svg'])
  for (const entry of performance.getEntriesByType('resource')) {
    const url = new URL(entry.name, window.location.origin)
    if (url.origin === window.location.origin && url.pathname.startsWith('/assets/')) {
      urls.add(`${url.pathname}${url.search}`)
    }
  }
  return [...urls]
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return

  try {
    const registration = await navigator.serviceWorker.register('/offline-sw.js')
    const ready = await navigator.serviceWorker.ready
    ready.active?.postMessage({ type: 'CACHE_SHELL' })
    ready.active?.postMessage({ type: 'CACHE_URLS', urls: assetUrls() })
    await registration.update().catch(() => undefined)
  } catch {
    // The page stays usable; the readiness checklist tells the user that the
    // offline shell is not available yet.
  }
}

const root = document.getElementById('offline-root')
if (root) {
  createRoot(root).render(<OfflineApp />)
  window.addEventListener('load', () => {
    if (NATIVE_APP) return
    registerServiceWorker().catch(() => undefined)
  })
}
