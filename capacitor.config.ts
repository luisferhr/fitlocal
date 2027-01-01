import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fitlocal.app',
  appName: 'FitLocal',
  webDir: 'dist',
  android: {
    backgroundColor: '#09090b',
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_fitlocal',
      iconColor: '#10b981',
    },
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'css',
    },
  },
};

export default config;
