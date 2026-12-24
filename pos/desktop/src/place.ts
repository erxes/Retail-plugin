import { type BrowserWindow, screen } from 'electron';
import { keep, kept, type Kept } from './kept.ts';

// Where the till's window is: kept between starts, and how it comes up again.

/** How long the window must be left alone before its place is kept. */
const SETTLED_AFTER = 1000;

/** Whether a screen still shows where the window was: one may be gone. */
const isOnScreen = ({ x, y, width, height }: NonNullable<Kept['window']>) => {
  const { workArea } = screen.getDisplayMatching({ x, y, width, height });

  return (
    x < workArea.x + workArea.width &&
    x + width > workArea.x &&
    y < workArea.y + workArea.height &&
    y + height > workArea.y
  );
};

/** Where to make the window: where it was, else wherever the system puts it. */
export const startingPlace = () => {
  const { window: place } = kept();

  return place && isOnScreen(place)
    ? { x: place.x, y: place.y, width: place.width, height: place.height }
    : { width: 1280, height: 800 };
};

const rememberPlace = (window: BrowserWindow) => {
  let settled: NodeJS.Timeout | undefined;

  const remember = () => {
    clearTimeout(settled);

    const maximized = window.isMaximized();
    const fullScreen = window.isFullScreen();
    const before = kept().window;

    // Minimised, or filling the screen, it doesn't say where it was, and it goes back there.
    if (fullScreen && before) keep({ window: { ...before, fullScreen } });
    else if (!window.isMinimized())
      keep({ window: { ...window.getNormalBounds(), maximized, fullScreen } });
  };

  const rememberSoon = () => {
    clearTimeout(settled);
    settled = setTimeout(remember, SETTLED_AFTER);
  };

  window.on('resize', rememberSoon);
  window.on('move', rememberSoon);
  window.on('maximize', rememberSoon);
  window.on('unmaximize', rememberSoon);
  window.on('enter-full-screen', rememberSoon);
  window.on('leave-full-screen', rememberSoon);
  window.on('close', remember);
  remember();
};

/**
 * Brings the window up: the first time as it was left at the last start, or maximised, then as it
 * was closed. Its place is remembered from the first time on: before it, the window has none.
 */
export const createOpening = (window: BrowserWindow) => {
  let isFirst = true;

  return () => {
    const place = kept().window;
    const maximizes = isFirst && (!place || place.maximized);
    const fills = isFirst ? place?.fullScreen : window.isFullScreen();

    if (window.isMinimized()) window.restore();

    if (!window.isVisible()) {
      // Shown while it fills the screen, Windows puts it back where it was: it fills it after.
      if (window.isFullScreen()) window.setFullScreen(false);

      if (maximizes) window.maximize();
      else window.show();

      if (fills) window.setFullScreen(true);
    }

    window.focus();

    if (isFirst) rememberPlace(window);

    isFirst = false;
  };
};
