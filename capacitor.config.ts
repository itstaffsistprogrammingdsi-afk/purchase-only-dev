import type { CapacitorConfig } from '@capacitor/cli'

const online = process.env.VITE_APP_MODE === 'online'

const config: CapacitorConfig = {
  appId: online ? 'id.dsi.purchaseonline' : 'id.dsi.purchaseoffline',
  appName: online ? 'DSI Purchase Online' : 'DSI Purchase Offline',
  webDir: online ? 'dist-native-online' : 'dist-native',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
