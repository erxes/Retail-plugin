import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';
import { config } from './config.ts';
import { log } from './log.ts';

/** Where the window was, and whether it filled the screen. */
const WindowPlace = z.object({
  x: z.int(),
  y: z.int(),
  width: z.int().positive(),
  height: z.int().positive(),
  maximized: z.boolean(),
  fullScreen: z.boolean(),
});

const Kept = z.object({
  /** The hub's port, part of the till's address: it stays the same as long as it can. */
  port: z.int().min(1).max(65_535).default(3489),
  /** Whether the store's other devices may open the till. */
  sharing: z.boolean().default(false),
  /** Null on the first start: the window opens maximised. */
  window: WindowPlace.nullable().default(null),
  /** The app updates itself from the tray and comes back there. */
  toTray: z.boolean().default(false),
});

export type Kept = z.infer<typeof Kept>;

const read = () => {
  if (!existsSync(config.keptFile)) return Kept.parse({});

  try {
    return Kept.parse(JSON.parse(readFileSync(config.keptFile, 'utf8')));
  } catch (error) {
    log.error('what the app kept can not be read: it starts anew', { err: error });

    return Kept.parse({});
  }
};

let current = read();

/** What the app remembers between starts. */
export const kept = () => current;

/** The till's address in the app's window: what it keeps on the device belongs to it. */
export const tillAddress = () => `http://127.0.0.1:${current.port}/`;

/** Remembers a change, in a new file put in the old one's place: a power cut leaves one whole. */
export const keep = (change: Partial<Kept>) => {
  current = { ...current, ...change };

  try {
    mkdirSync(dirname(config.keptFile), { recursive: true });
    writeFileSync(`${config.keptFile}.new`, JSON.stringify(current), { flush: true });
    renameSync(`${config.keptFile}.new`, config.keptFile);
  } catch (error) {
    log.error('a change of the app was not kept', { err: error, change });
  }
};
