import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.abyanfn.f1manager',
  appName: 'F1 Manager Mobile 3D',
  webDir: 'dist',
  android: {
    backgroundColor: '#0b0e14',
    allowMixedContent: false,
    webContentsDebuggingEnabled: true,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
