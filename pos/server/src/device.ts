import type { TillPlatform } from '@retail/api/pos-client';

// What the hub runs on: Node in the Windows app and in development, a web worker in the Android
// one. The entry of each says which (`useDevice`); the rest of the hub asks `device()`.

/** A value SQLite keeps, as the hub binds and reads it. */
export type SqlValue = string | number | null;

export interface Device {
  platform: TillPlatform;
  /** What the device is called: a computer's name, a tablet's model. */
  model: string;
  /** The app's version. */
  version: string;
  /** Opens the hub's database anew: a transaction a stopped hub left open is given up. */
  open: () => Promise<void>;
  /** Runs one SQL statement; each row as its columns' values, in order. */
  query: (sql: string, params: SqlValue[]) => Promise<SqlValue[][]>;
}

let current: Device | undefined;

/** Says what the hub runs on, before anything of it starts. */
export const useDevice = (device: Device) => {
  current = device;
};

export const device = () => {
  if (!current) throw new Error('The hub was started without a device');

  return current;
};
