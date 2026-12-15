import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.llegamos.transporte',
  appName: 'LLEGAMOS',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    useLegacyBridge: true,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_llegamos',
      iconColor: '#ff9162',
    },
  },
};

export default config;
