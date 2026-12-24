import { Capacitor } from '@capacitor/core';
import { tabletApp } from './tabletApp';
import { isTablet, type Tablet, type TillApp } from './tillApp';

declare global {
  interface Window {
    /** The Windows app's preload puts it there. */
    erxesPos?: TillApp;
  }
}

/** The tablet whose app the till runs in; null elsewhere. */
export const tablet = (): Tablet | null => {
  const platform = Capacitor.getPlatform();

  return isTablet(platform) ? platform : null;
};

/** The app the till runs in; null in a browser: another device's, or a developer's. */
export const findTillApp = async (): Promise<TillApp | null> => {
  const platform = tablet();

  return window.erxesPos ?? (platform && tabletApp(platform));
};
