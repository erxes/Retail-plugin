import type { CapacitorConfig } from '@capacitor/cli';

// The Capacitor CLI reads this file's exports as the app's config.

export const appId = 'io.erxes.pos';

export const appName = 'erxes POS';

export const webDir = '../ui/dist';

export const server: CapacitorConfig['server'] = {
  // http://localhost: an https page may not reach the store's own PosAPI, which speaks plain http.
  androidScheme: 'http',
  // Shown instead of the till where the WebView is older than `minWebViewVersion`.
  errorPath: 'old-webview.html',
};

export const android: CapacitorConfig['android'] = {
  minWebViewVersion: 111,
  loggingBehavior: 'debug',
};

export const ios: CapacitorConfig['ios'] = {
  loggingBehavior: 'debug',
  allowsLinkPreview: false,
};

export const plugins: CapacitorConfig['plugins'] = {
  // The till is light whatever the tablet's theme, so the clock and battery above it are dark.
  SystemBars: { style: 'LIGHT' },
  // MainActivity answers the back button.
  App: { disableBackButtonHandler: true },
};
