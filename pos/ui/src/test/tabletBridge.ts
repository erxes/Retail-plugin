import { afterEach, vi } from 'vite-plus/test';
import type { Tablet } from '@/device/tillApp';

/** The app's side of each call, by `Plugin.method`. */
export type Native = Record<string, (options: Record<string, unknown>) => unknown>;

type Opened = (data: { url: string }) => void;

/** What the app answers now, who listens for its links, and the one it was started with. */
let native: Native = {};
let started: string | undefined;
const listeners = new Set<Opened>();

const promises = (name: string, methods: string[]) => ({
  name,
  methods: [
    ...methods.map((method) => ({ name: method, rtype: 'promise' })),
    { name: 'addListener' },
    { name: 'removeListener' },
  ],
});

/**
 * Capacitor's bridge, as the tablet's app puts it on the page before anything of the page runs: so import
 * this first, and the module under test after `standInTablet`. Capacitor takes the bridge once.
 */
Object.assign(globalThis, {
  Capacitor: {
    PluginHeaders: [
      promises('Till', ['open', 'query', 'info', 'printers', 'print']),
      promises('App', ['getLaunchUrl']),
      promises('CapacitorHttp', ['request', 'get']),
    ],
    nativePromise: async (plugin: string, method: string, options?: Record<string, unknown>) => {
      const answer = native[`${plugin}.${method}`];

      if (!answer) throw new Error(`No stand-in for ${plugin}.${method}`);

      return answer(options ?? {});
    },
    nativeCallback: (
      _plugin: string,
      _method: string,
      { eventName }: { eventName: string },
      callback: Opened,
    ) => {
      if (eventName !== 'appUrlOpen') return '1';

      listeners.add(callback);

      // The link the app was started with waits for the first who listens.
      if (started) callback({ url: started });

      started = undefined;

      return '1';
    },
  },
});

/** What each platform's app puts on the page, by which Capacitor tells them apart. */
const BRIDGES: Record<Tablet, () => void> = {
  android: () => vi.stubGlobal('androidBridge', { postMessage: () => undefined }),
  ios: () =>
    vi.stubGlobal('webkit', { messageHandlers: { bridge: { postMessage: () => undefined } } }),
};

/**
 * The tablet's app around the page, its plugins answered by `answers`. `startedWith` is the link it
 * was opened with; the `open` this returns opens another.
 */
export const standInTablet = (
  answers: Native,
  { startedWith, platform = 'android' }: { startedWith?: string; platform?: Tablet } = {},
) => {
  native = answers;
  started = startedWith;
  BRIDGES[platform]();

  return {
    open: (url: string) => {
      for (const listener of listeners) listener({ url });
    },
  };
};

afterEach(() => {
  listeners.clear();
  vi.unstubAllGlobals();
  vi.resetModules();
});
