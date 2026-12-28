import type { CapacitorConfig } from '@capacitor/cli';

const isBeta = process.env.APP_FLAVOR === 'beta';

const config: CapacitorConfig = {
  appId: isBeta ? 'com.abyanfn.f1manager' : 'com.abyanfn.f1manager.dev',
  appName: isBeta ? 'F1 Manager Beta' : 'F1 Manager Dev',
  webDir: 'dist',
  android: {
    backgroundColor: '#0b0e14',
    allowMixedContent: false,
    webContentsDebuggingEnabled: !isBeta,
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
