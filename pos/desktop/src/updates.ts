import { existsSync } from 'node:fs';
import { app } from 'electron';
import { NsisUpdater } from 'electron-updater';
import { config } from './config.ts';
import { keep } from './kept.ts';
import { log } from './log.ts';

/** How often the app looks for an update. */
const LOOK_EVERY = 4 * 60 * 60 * 1000;

/** How often it looks whether nobody uses the till, to install one by itself. */
const IDLE_EVERY = 60_000;

/** An app that ends for its installer is gone by then. */
const GONE_WITHIN = 15_000;

const say = (level: keyof typeof log) => (message: unknown) =>
  log[level](message instanceof Error ? message.message : String(message));

/**
 * Keeps the Windows app up to date from its rolling release (`publish` in package.json): looks for
 * a new version, fetches it quietly and says it is ready (`onReady`). It installs when the cashier
 * asks, by itself once nobody `isIdle` uses the till, or as the app ends. Without the internet it
 * looks again later. `end` stops the hub first, as the installer replaces its files.
 */
export const startUpdates = ({
  onReady,
  isIdle,
  end,
}: {
  onReady: (version: string) => void;
  isIdle: () => boolean;
  end: () => Promise<void>;
}) => {
  if (!config.packaged || process.platform !== 'win32') return { install: async () => {} };

  const updater = new NsisUpdater();
  let installer: string | null = null;
  let isInstalling = false;

  updater.logger = { info: say('info'), warn: say('warn'), error: say('error') };
  // There is none: without this it warns at every download.
  updater.disableWebInstaller = true;

  const look = () => {
    updater.checkForUpdates().catch(() => {
      // The updater has logged it already: there is no internet, or no release.
    });
  };

  const install = async ({ toTray }: { toTray: boolean }) => {
    if (installer === null || isInstalling) return;

    // An antivirus may have taken it away since.
    if (!existsSync(installer)) {
      installer = null;
      look();

      return;
    }

    isInstalling = true;
    keep({ toTray });
    await end();
    updater.quitAndInstall(true, true);

    setTimeout(() => {
      log.error('the update did not install: the app starts again');
      app.relaunch({ args: [] });
      app.exit();
    }, GONE_WITHIN);
  };

  updater.on('update-downloaded', ({ version, downloadedFile }) => {
    installer = downloadedFile;
    onReady(version);
  });

  look();
  setInterval(look, LOOK_EVERY);
  setInterval(() => {
    if (isIdle()) void install({ toTray: true });
  }, IDLE_EVERY);

  return { install: () => install({ toTray: false }) };
};
