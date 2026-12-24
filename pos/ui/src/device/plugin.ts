import { registerPlugin } from '@capacitor/core';

/** What a tablet's app does for the till and its hub: `TillPlugin.kt` and `TillPlugin.swift` in pos/mobile. */
interface TillPlugin {
  /** Opens the hub's database (pos.db) anew, closing one left open. */
  open: () => Promise<void>;
  /** One statement; `params` and `rows` are JSON text: values, and rows of values in column order. */
  query: (options: { sql: string; params: string }) => Promise<{ rows: string }>;
  info: () => Promise<{ model: string; version: string }>;
  /** Bluetooth ones the tablet is paired with, and USB ones plugged in; an iPad knows none. */
  printers: () => Promise<{ printers: { id: string; name: string }[] }>;
  /** `problem` is a `PrintProblem`, or null. `printer` null: the tablet's own print dialog. */
  print: (options: { printer: string | null; paper: number }) => Promise<{
    problem: string | null;
  }>;
}

export const till = registerPlugin<TillPlugin>('Till');
