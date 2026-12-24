import type { TillApp } from '@retail/pos-ui/till-app';
import { contextBridge, ipcRenderer } from 'electron';
import { z } from 'zod';
import { CALL, LISTENS, type News, PrintAnswer, PrintersAnswer, SharingAnswer } from './bridge.ts';

// Runs in the till's page before the till does, and gives it the app as `window.erxesPos`.

const PLATFORMS = new Map<string, TillApp['platform']>([
  ['win32', 'windows'],
  ['darwin', 'mac'],
]);

const VERSION = '--till-version=';

/** The version the app started the page with (window.ts). */
const version = process.argv.find((arg) => arg.startsWith(VERSION))?.slice(VERSION.length) ?? '';

/** Hears a piece of news; the app holds it back until the page says it listens. */
const hear = (news: News, listener: (value: string) => void) => {
  const pass = (_event: unknown, value: unknown) => listener(z.string().parse(value));

  ipcRenderer.on(news, pass);
  ipcRenderer.send(LISTENS, news, true);

  return () => {
    ipcRenderer.off(news, pass);

    if (ipcRenderer.listenerCount(news) === 0) ipcRenderer.send(LISTENS, news, false);
  };
};

const app: TillApp = {
  platform: PLATFORMS.get(process.platform) ?? 'linux',
  version,
  print: async (job) => PrintAnswer.parse(await ipcRenderer.invoke(CALL.print, job)),
  printers: async () => PrintersAnswer.parse(await ipcRenderer.invoke(CALL.printers)),
  onSetupLink: (listener) => hear('till:setup-link', listener),
  updates: {
    onReady: (listener) => hear('till:update', listener),
    install: async () => {
      await ipcRenderer.invoke(CALL.installUpdate);
    },
  },
  sharing: {
    read: async () => SharingAnswer.parse(await ipcRenderer.invoke(CALL.readSharing)),
    change: async (on) => SharingAnswer.parse(await ipcRenderer.invoke(CALL.changeSharing, on)),
  },
};

contextBridge.exposeInMainWorld('erxesPos', app);
