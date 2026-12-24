import { join } from 'node:path';
import { BrowserWindow, nativeTheme } from 'electron';
import { config } from './config.ts';
import { guard } from './guard.ts';
import { tillAddress } from './kept.ts';
import { bindKeys } from './keys.ts';
import { log } from './log.ts';
import { createOpening, startingPlace } from './place.ts';
import { problemScreen, startingScreen } from './screens.ts';

/** How long to wait before a page that broke is opened again. */
const AGAIN_AFTER = 1000;

/**
 * How often what the page keeps goes to the disk, a cart not yet saved above all. Chromium itself may
 * hold it back for a minute, and a power cut would take it.
 */
const KEEP_EVERY = 5000;

const createWindow = () =>
  new BrowserWindow({
    ...startingPlace(),
    show: false,
    title: 'erxes POS',
    // As the app's first screen is, so the window doesn't flash.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#09090b' : '#ffffff',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      // The page's own TillApp says it (preload.ts).
      additionalArguments: [`--till-version=${config.version}`],
      sandbox: true,
      contextIsolation: true,
      devTools: !config.packaged,
      // It would fetch dictionaries, and there is none for Mongolian.
      spellcheck: false,
    },
  });

/** Chromium's word for a page left before it opened, as when another one is asked for meanwhile. */
const ABORTED = -3;

const isTill = (url: string) => URL.parse(url)?.origin === URL.parse(tillAddress())?.origin;

/**
 * The till's window. It shows the app's own screens until the hub is up; closed, it hides and the
 * app goes on. `onRetry` hears that the cashier asks for another try, `onShutdown` that Windows ends
 * every program, as it does without closing the window.
 */
export const createTillWindow = ({
  onRetry,
  onShutdown,
}: {
  onRetry: () => void;
  onShutdown: () => void;
}) => {
  const window = createWindow();
  const contents = window.webContents;
  let shown = '';
  let closes = false;
  let hiddenAt: number | null = Date.now();

  /** Opens a page, unless the window shows it already. */
  const show = (url: string) => {
    if (shown === url) return;

    shown = url;
    window.loadURL(url).catch((error: unknown) => {
      log.warn('a page did not open', { err: error });
    });
  };

  guard(contents, isTill);
  bindKeys(window);

  // The till's address opens from the till alone: from a screen of the app it is another try.
  contents.on('will-navigate', (event) => {
    if (isTill(shown)) return;

    event.preventDefault();
    show(startingScreen());
    onRetry();
  });

  // The hub may have died while its page loaded, and a page may crash: it is opened again.
  contents.on('did-fail-load', (_event, code, _why, _url, isMainFrame) => {
    if (!isMainFrame || code === ABORTED || !isTill(shown)) return;

    show(startingScreen());
    setTimeout(() => {
      if (shown === startingScreen()) show(tillAddress());
    }, AGAIN_AFTER);
  });
  contents.on('render-process-gone', (_event, { reason, exitCode }) => {
    log.error('the page is gone', { reason, exitCode });
    setTimeout(() => {
      if (!window.isDestroyed()) contents.reload();
    }, AGAIN_AFTER);
  });

  window.on('show', () => {
    hiddenAt = null;
  });
  window.on('hide', () => {
    hiddenAt = Date.now();
  });
  window.on('close', (event) => {
    if (closes) return;

    event.preventDefault();
    window.hide();
  });

  window.on('session-end', onShutdown);

  const keeping = setInterval(() => contents.session.flushStorageData(), KEEP_EVERY);

  window.on('closed', () => clearInterval(keeping));

  show(startingScreen());

  return {
    contents,
    /** The hub is up: shows the till, unless it does already. */
    showTill: () => show(tillAddress()),
    /** Tells the cashier the till does not open. */
    showProblem: () => show(problemScreen(tillAddress(), config.logFile)),
    open: createOpening(window),
    /** How long it has been closed to the tray, in ms; 0 while it is open. */
    hiddenFor: () => (hiddenAt === null ? 0 : Date.now() - hiddenAt),
    /** From now on closing it closes it. */
    letClose: () => {
      closes = true;
    },
  };
};

export type TillWindow = ReturnType<typeof createTillWindow>;
