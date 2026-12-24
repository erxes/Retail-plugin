import type { BrowserWindow } from 'electron';

// The keys a browser has and a window without a menu lacks. Read by where they are on the keyboard,
// so they work in Mongolian too.

const SMALLEST = -3;
const LARGEST = 5;

/** Makes the window's page larger or smaller by a step, about a tenth; the app remembers it. */
const zoom = (window: BrowserWindow, step: number) => {
  const contents = window.webContents;

  contents.zoomLevel = Math.min(LARGEST, Math.max(SMALLEST, contents.zoomLevel + step));
};

const actual = (window: BrowserWindow) => {
  window.webContents.zoomLevel = 0;
};

const reload = (window: BrowserWindow) => window.webContents.reload();

type Action = (window: BrowserWindow) => void;

const ALONE = new Map<string, Action>([
  ['F11', (window) => window.setFullScreen(!window.isFullScreen())],
  ['F5', reload],
]);

const WITH_CONTROL = new Map<string, Action>([
  ['Equal', (window) => zoom(window, 0.5)],
  ['NumpadAdd', (window) => zoom(window, 0.5)],
  ['Minus', (window) => zoom(window, -0.5)],
  ['NumpadSubtract', (window) => zoom(window, -0.5)],
  ['Digit0', actual],
  ['Numpad0', actual],
  ['KeyR', reload],
]);

export const bindKeys = (window: BrowserWindow) => {
  const contents = window.webContents;

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.alt) return;

    const act = (input.control || input.meta ? WITH_CONTROL : ALONE).get(input.code);

    if (!act) return;

    event.preventDefault();
    act(window);
  });

  contents.on('zoom-changed', (_event, direction) => {
    zoom(window, direction === 'in' ? 0.5 : -0.5);
  });
};
