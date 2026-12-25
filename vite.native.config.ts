import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Build khusus APK: aset dibundel, tanpa service worker, dan API memakai
 * origin absolut. URL server bisa diganti lewat VITE_API_BASE saat build.
 */
const apiBase = process.env.VITE_API_BASE ?? 'https://purchase-only.103-42-244-197.sslip.io'
const appMode = process.env.VITE_APP_MODE === 'online' ? 'online' : 'offline'

export default defineConfig({
  root: 'native',
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./inertia', import.meta.url)),
    },
  },
  define: {
    'import.meta.env.VITE_API_BASE': JSON.stringify(apiBase.replace(/\/$/, '')),
    'import.meta.env.VITE_NATIVE_APP': JSON.stringify('true'),
    'import.meta.env.VITE_APP_MODE': JSON.stringify(appMode),
  },
  build: {
    outDir: appMode === 'online' ? '../dist-native-online' : '../dist-native',
    emptyOutDir: true,
    target: 'es2020',
  },
})
