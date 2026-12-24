import { app, Menu } from 'electron';
import { z } from 'zod';
import type { News } from './bridge.ts';
import { createHub } from './hub.ts';
import { keep, kept } from './kept.ts';
import { log } from './log.ts';
import { createNews } from './news.ts';
import { serveTill } from './till.ts';
import { createTray } from './tray.ts';
import { startUpdates } from './updates.ts';
import { createTillWindow, type TillWindow } from './window.ts';

// The Windows app of the till: a window on the hub it runs. One starts per computer; another start
// brings the first one's window up and passes on the link it was opened with.

/** The setup link of a till, as retail's page opens the app with it. */
const SCHEME = 'erxes-pos:';

/** How long the window is closed before the app may update itself. */
const IDLE_AFTER = 10 * 60 * 1000;

/** The setup link among a program's arguments: how Windows hands one over. */
const linkIn = (args: string[]) => args.find((arg) => arg.startsWith(SCHEME)) ?? null;

const Another = z.object({ link: z.string().nullable() });

let window: TillWindow | undefined;

const tell = (name: News, value: string) => window?.contents.send(name, value);

const news = {
  'till:setup-link': createNews((link) => tell('till:setup-link', link), { once: true }),
  'till:update': createNews((version) => tell('till:update', version), { once: false }),
};

const start = () => {
  const hub = createHub({
    onUp: () => window?.showTill(),
    onTrouble: () => window?.showProblem(),
  });

  const opened = createTillWindow({ onRetry: hub.again, onShutdown: () => void hub.end() });

  window = opened;
  createTray({ onOpen: opened.open });

  const updates = startUpdates({
    onReady: news['till:update'].set,
    // Another device may sell through this one while its window is closed.
    isIdle: () => opened.hiddenFor() > IDLE_AFTER && !kept().sharing,
    end: hub.end,
  });

  serveTill({ contents: opened.contents, hub, news, installUpdate: updates.install });

  // It updated itself from the tray, so it comes back there.
  if (kept().toTray) keep({ toTray: false });
  else opened.open();

  app.on('activate', opened.open);
  app.on('before-quit', (event) => {
    opened.letClose();

    if (!hub.isOn()) return;

    event.preventDefault();
    void hub.end().then(() => app.quit());
  });

  void hub.start();
};

const run = (link: string | null) => {
  if (link) news['till:setup-link'].set(link);

  // A Mac hands links over so, a cold start's too.
  app.on('open-url', (event, url) => {
    event.preventDefault();
    news['till:setup-link'].set(url);
    window?.open();
  });

  app.on('second-instance', (_event, _args, _folder, data) => {
    const another = Another.safeParse(data).data;

    if (another?.link) news['till:setup-link'].set(another.link);

    window?.open();
  });

  // The till has its own; on a Mac the menu is what copies and quits.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);

  // As the installer names the app's shortcuts, so Windows sees one app.
  app.setAppUserModelId('io.erxes.pos');

  app
    .whenReady()
    .then(start, (error: unknown) => log.error('the app did not start', { err: error }));
};

// Logged: Electron would show the cashier its own window with the error in English.
process.on('uncaughtException', (error) => log.error('the app failed', { err: error }));

process.on('unhandledRejection', (error) => log.error('the app failed', { err: error }));

const link = linkIn(process.argv);

if (app.requestSingleInstanceLock({ link })) run(link);
else app.quit();
