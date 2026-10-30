import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'شامل',
  slug: 'shamel-browser',
  version: '0.2.1',
  icon: './icon.png',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: process.env.IOS_BUNDLE_IDENTIFIER || 'sa.shamel.browser',
    buildNumber: process.env.IOS_BUILD_NUMBER || '1',
    supportsTablet: false,
    infoPlist: {
      CFBundleDisplayName: 'شامل',
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsArbitraryLoadsInWebContent: true },
      UIBackgroundModes: [],
      LSApplicationQueriesSchemes: ['mailto', 'tel'],
    },
  },
  plugins: [],
  extra: process.env.EXPO_PROJECT_ID ? { eas: { projectId: process.env.EXPO_PROJECT_ID } } : {},
};
export default config;
