import { Window } from 'happy-dom';

// The setup page in the browser of each kind of device, for its tests.

export const DEVICES = {
  windows: {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36',
  },
  edge: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Edg/143.0.0.0' },
  firefox: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Firefox/140.0' },
  oldWindows: { userAgent: 'Mozilla/5.0 (Windows NT 6.1; Win64; x64) Chrome/109.0.0.0' },
  android: { userAgent: 'Mozilla/5.0 (Linux; Android 13; K) Chrome/143.0.0.0', maxTouchPoints: 5 },
  /** A big tablet, whose Chrome asks for desktop pages. */
  tablet: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0.0.0', maxTouchPoints: 10 },
  messenger: {
    userAgent:
      'Mozilla/5.0 (Linux; Android 13; SM-X200; wv) Chrome/143.0.0.0 [FB_IAB/Orca-Android]',
    maxTouchPoints: 5,
  },
  ipad: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 },
  iphone: {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)',
    maxTouchPoints: 5,
  },
  mac: { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 },
};

/** Lets some seconds go by on the page's clock. */
const pass = (window: Window, seconds: number) => {
  window.eval(`{ const then = Date.now() + ${seconds * 1000}; Date.now = () => then; }`);
};

export interface Opened {
  /** What is after the link's #. */
  hash?: string;
  language?: string;
  /** What the browser says the device is when the page asks: Chrome on Android does. */
  model?: string;
  /** What the page kept in this tab before, and how many seconds ago. */
  kept?: Record<string, string>;
  ago?: number;
}

/** The page of the API at `base`, as a device's browser has it. */
export const openPage = async (
  base: string,
  device: keyof typeof DEVICES,
  { hash = '', language = 'en-US', model, kept = {}, ago = 0 }: Opened = {},
) => {
  const window = new Window({
    url: `${base}/pos${hash}`,
    settings: {
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
      navigator: DEVICES[device],
    },
  });

  const { document } = window;

  Object.defineProperty(window.navigator, 'language', { value: language });

  if (model)
    Object.defineProperty(window.navigator, 'userAgentData', {
      value: { getHighEntropyValues: async () => ({ model }) },
    });

  for (const [key, value] of Object.entries(kept)) window.sessionStorage.setItem(key, value);

  pass(window, ago);
  // A download leaves the browser on the page.
  window.addEventListener('click', (event) => event.preventDefault());
  document.write(await (await fetch(`${base}/pos`)).text());
  await window.happyDOM.waitUntilComplete();

  const input = document.querySelector('input');
  const form = document.querySelector('form');

  if (!input || !form) throw new Error('The page asks for no code');

  const shown = (selector: string) =>
    [...document.querySelectorAll(selector)].filter((one) => !one.closest('[hidden]'));

  const press = (words: string) =>
    shown('button, a')
      .find((one) => one.textContent.includes(words))
      ?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));

  return {
    window,
    focused: () => document.activeElement?.id,
    code: () => input.value,
    type: (text: string) => {
      input.value = text;
      input.dispatchEvent(new window.Event('input'));
    },
    /** Presses the one button, and answers where that took the browser. */
    connect: async () => {
      form.requestSubmit();
      await window.happyDOM.waitUntilComplete();

      return window.location.href;
    },
    /** The files its big buttons, or its links in the text, download. */
    files: (links: 'a.button' | 'p a') =>
      shown(links).map((link) => link.getAttribute('href')?.split('/').at(-1)),
    says: (words: string) =>
      shown('p, h1, h2, li, summary, button').some((one) => one.textContent.includes(words)),
    /** Presses the download, is away for some seconds with it, and comes back. */
    download: (seconds: number) => {
      press('аппыг татах');
      pass(window, seconds);
      window.dispatchEvent(new window.Event('focus'));
    },
    press,
    kept: () => Object.fromEntries(Object.entries(window.sessionStorage)),
    /** What it tells to press on the device itself, in order. */
    keys: () =>
      shown('kbd')
        .map((key) => key.textContent)
        .join(' '),
  };
};
