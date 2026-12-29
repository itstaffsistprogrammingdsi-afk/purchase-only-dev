import type { CapacitorConfig } from '@capacitor/cli'

const online = process.env.VITE_APP_MODE === 'online'
const apiBase = process.env.VITE_API_BASE || 'https://purchase-only.103-42-244-197.sslip.io'
let apiHost = 'purchase-only.103-42-244-197.sslip.io'
try {
  apiHost = new URL(apiBase).hostname
} catch {
  // Nilai env tidak valid ditangani oleh runtime API.
}

const config: CapacitorConfig = {
  appId: online ? 'id.dsi.purchaseonline' : 'id.dsi.purchaseoffline',
  appName: online ? 'DSI Purchase Online' : 'DSI Purchase Offline',
  webDir: online ? 'dist-native-online' : 'dist-native',
  server: {
    androidScheme: 'https',
    allowNavigation: [apiHost, 'satu.dsicorp.id'],
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
