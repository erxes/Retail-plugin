import { CapacitorHttp } from '@capacitor/core';
import { z } from 'zod';
import { announcer } from './announcer';
import type { Updates } from './tillApp';

/** Where every release of the apps is: the Windows one, the Android one and what version they are. */
const RELEASE = 'https://github.com/erxes/Retail-plugin/releases/download/pos';

const APK = `${RELEASE}/erxes-POS.apk`;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const TIMEOUT_MS = 20_000;

/** The numbers of a version, `1.10.2`; undefined for anything else. */
const numbersOf = (version: string) =>
  /^(\d+)\.(\d+)\.(\d+)$/u.exec(version.trim())?.slice(1).map(Number);

/** Whether a version comes after the current one: 1.10.0 after 1.9.3. */
const isNewer = (version: string, current: string) => {
  const theirs = numbersOf(version);
  const ours = numbersOf(current);

  if (!theirs || !ours) return false;

  const at = theirs.findIndex((number, index) => number !== ours[index]);

  return (theirs[at] ?? 0) > (ours[at] ?? 0);
};

/** The version the release's `latest.yml` names. */
const latestVersion = async () => {
  const answer = await CapacitorHttp.get({
    url: `${RELEASE}/latest.yml`,
    responseType: 'text',
    connectTimeout: TIMEOUT_MS,
    readTimeout: TIMEOUT_MS,
  });

  if (answer.status !== 200) throw new Error(`The release answered ${answer.status}`);

  return /^version:\s*['"]?([\d.]+)/mu.exec(z.string().parse(answer.data))?.[1] ?? '';
};

/**
 * Looks for a newer version now and once a day, and tells it. Offline, as a shop often opens, it
 * looks again every hour until it has an answer.
 */
const watchForUpdate = (current: string, tell: (version: string) => void) => {
  const look = async () => {
    const version = await latestVersion().catch(() => null);

    if (version !== null && isNewer(version, current)) tell(version);

    setTimeout(() => void look(), version === null ? HOUR : DAY);
  };

  void look();
};

/** The Android app's updates: a newer one in the release, which the cashier's browser downloads. */
export const androidUpdates = (version: string): Updates => {
  const found = announcer();

  watchForUpdate(version, found.say);

  return {
    onReady: found.listen,
    // The page stays: Android hands an address that isn't the app's to the browser, which gets the file.
    install: async () => {
      window.open(APK);
    },
  };
};
