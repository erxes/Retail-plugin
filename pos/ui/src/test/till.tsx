import { getDefaultStore } from 'jotai';
import { MotionGlobalConfig } from 'motion/react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, vi } from 'vite-plus/test';
import type { TillApp } from '@/device/tillApp';
import { isAsked } from './hub';

// The till as a cashier sees it, over the hub a test stands in for (`./hub.ts`, imported first).

// Vitest gives the till's own files the router's CommonJS build, and Node gives erxes-ui the other:
// two routers, each without the other's address. This is the one erxes-ui has.
vi.mock(import('react-router'), () => import('react-router-dom'));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The page draws with nothing moving: a test ends before an animation does, and happy-dom, unlike a
// browser, takes one cut short for an error.
MotionGlobalConfig.skipAnimations = true;

Object.assign(Element.prototype, { animate: undefined });

// Read once before the tests: the first time takes seconds, each load after it none.
await import('@/app/App');

declare global {
  interface Window {
    /** Moves the page to any address, which no page can do itself without being left. */
    happyDOM: { setURL: (url: string) => void };
  }
}

let root: Root | undefined;

const TICK_MS = 5;

/** So many ticks with nothing asked: an answer may have the till ask for more once it is drawn. */
const QUIET_TICKS = 8;

/** Waits until all the till asked for has come and is drawn. */
export const settle = async () => {
  for (let quiet = 0; quiet < QUIET_TICKS; quiet = isAsked() ? 0 : quiet + 1)
    await act(async () => new Promise((done) => setTimeout(done, TICK_MS)));
};

/** Lets time pass for the till, in a test that has it with `vi.useFakeTimers`. */
export const later = async (ms: number) => {
  await act(async () => vi.advanceTimersByTimeAsync(ms));
  await settle();
};

/** An app around the till that does nothing, but for what a test gives it. */
export const appOf = (change: Partial<TillApp> = {}): TillApp => ({
  platform: 'windows',
  version: '1.4.0',
  print: async () => null,
  printers: async () => [],
  onSetupLink: () => () => undefined,
  updates: { onReady: () => () => undefined, install: async () => undefined },
  ...change,
});

const close = async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
};

/** Where a till's page is opened: on the till itself, or from another device of the store. */
const ON_TILL = 'http://localhost:3489';

export const ELSEWHERE = 'http://192.168.1.20:3489';

/**
 * Loads the till's page as a device does, with nothing left of the last one but what it keeps:
 * in a browser, or in `app`; its cashier signed in unless said otherwise.
 */
export const openTill = async ({
  path = '/',
  app = null,
  signedIn = true,
  at = ON_TILL,
}: { path?: string; app?: TillApp | null; signedIn?: boolean; at?: string } = {}) => {
  await close();
  window.happyDOM.setURL(`${at}${path}`);

  if (signedIn) localStorage.setItem('posSessionToken', JSON.stringify('session-1'));

  vi.resetModules();

  const [{ App }, { tillAppAtom }] = await Promise.all([
    import('@/app/App'),
    import('@/store/device.store'),
  ]);

  getDefaultStore().set(tillAppAtom, app);

  const page = document.createElement('div');

  document.body.append(page);
  root = createRoot(page);
  await act(async () => root?.render(<App />));
  await settle();
};

afterEach(async () => {
  await close();
  localStorage.clear();
  sessionStorage.clear();
  document.title = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The words on the page, a toast's too. */
export const words = () => document.body.textContent ?? '';

const named = (element: Element) =>
  element.getAttribute('aria-label') ??
  element.getAttribute('title') ??
  element.textContent?.trim() ??
  '';

const PRESSED =
  'button, a, [role="tab"], [role="switch"], [role="combobox"], [role="option"], [role="menuitem"]';

/** The dialog on top, whose buttons come before the same ones under it: those can't be reached. */
const topDialog = () =>
  [
    ...document.querySelectorAll('[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"]'),
  ].at(-1);

/** A button, link, tab or choice by the name a screen reader gives it. */
export const button = (name: string) => {
  const found = [topDialog(), document]
    .flatMap((where) => [...(where?.querySelectorAll<HTMLElement>(PRESSED) ?? [])])
    .find((one) => named(one) === name);

  if (!found) throw new Error(`No «${name}» on the page`);

  return found;
};

const pressOn = async (element: Element) => {
  const at = { bubbles: true, cancelable: true, button: 0 };

  await act(async () => {
    element.dispatchEvent(new PointerEvent('pointerdown', at));
    element.dispatchEvent(new MouseEvent('mousedown', at));
    element.dispatchEvent(new PointerEvent('pointerup', at));
    element.dispatchEvent(new MouseEvent('mouseup', at));
    element.dispatchEvent(new MouseEvent('click', at));
  });
  await settle();
};

/** Presses like a pointer does: down, up, then click. */
export const press = (name: string) => pressOn(button(name));

/** Presses beside the dialog that is open, on what dims the page. */
export const pressBeside = () => {
  const beside = document.querySelector('[role="dialog"]')?.parentElement;

  if (!beside) throw new Error('No dialog on the page');

  return pressOn(beside);
};

/** The field a label names. */
export const field = (label: string) => {
  const found = [...document.querySelectorAll('label')].find((one) =>
    one.textContent?.trim().startsWith(label),
  );

  const input = found && document.getElementById(found.htmlFor);

  if (!(input instanceof HTMLInputElement)) throw new Error(`No field «${label}» on the page`);

  return input;
};

/** Types over what an input has. */
export const typeInto = async (input: Element | null, text: string) => {
  // React listens to its own copy of the value, so it is set as the browser sets it.
  const { prototype } =
    input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;

  if (!input) throw new Error('Nothing to type into');

  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};

/** Types over what the field of a label has. */
export const type = (label: string, text: string) => typeInto(field(label), text);

/** What Windows gives for a scanner's keys while the computer's keyboard is in Mongolian. */
const MONGOLIAN: Record<string, string> = {
  1: '№',
  2: '-',
  3: '"',
  4: '₮',
  5: ':',
  6: '.',
  7: '_',
  8: ',',
  9: '%',
  0: '?',
  A: 'Й',
  B: 'М',
  '-': 'е',
};

/** A scanner's key for one character of a barcode, as it types it on an English keyboard. */
const keyOf = (character: string) => ({
  key: character,
  code: character === '-' ? 'Minus' : `${/\d/u.test(character) ? 'Digit' : 'Key'}${character}`,
  shiftKey: /[A-Z]/u.test(character),
});

/** Holds the page up, as drawing does on a cheap tablet. */
const hold = (ms: number) => {
  const until = performance.now() + ms;

  while (performance.now() < until) continue;
};

/**
 * Scans a barcode: its keys at once, then Enter, wherever the cursor is. A page that is `busy` comes
 * to each of them so many milliseconds after the one before.
 */
export const scan = async (barcode: string, { mongolian = false, busy = 0 } = {}) => {
  const target = document.activeElement ?? document.body;

  const keys = Array.from(barcode, (character) => ({
    ...keyOf(character),
    key: mongolian ? (MONGOLIAN[character] ?? '') : character,
  }));

  const presses = [...keys, { key: 'Enter', code: 'Enter' }].map(
    (key) => new KeyboardEvent('keydown', { ...key, bubbles: true }),
  );

  await act(async () => {
    for (const pressed of presses) {
      target.dispatchEvent(pressed);
      hold(busy);
    }
  });
  await settle();
};
