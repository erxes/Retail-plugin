import { hostname } from 'node:os';
import { join } from 'node:path';
import { app } from 'electron';

// Where the app's parts are and what it keeps where. Packaged, the hub and the till lie beside the
// app; run from source, they are what their own folders last built.

// From source it keeps its own data, never the installed app's.
if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', join(app.getPath('appData'), `${app.getName()} dev`));
}

const root = app.getAppPath();
const data = app.getPath('userData');

/** A folder of another part of the POS: packaged as `name`, or as its own build left it. */
const part = (name: string, built: string) =>
  app.isPackaged ? join(process.resourcesPath, name) : join(root, '..', built);

export const config = {
  packaged: app.isPackaged,
  version: app.getVersion(),
  /** What retail shows beside the device: the computer's name. */
  model: hostname(),
  /** The hub's one-file bundle (pos/server), and the till's build it serves (pos/ui). */
  hubFile: join(part('hub', 'server/dist'), 'main.mjs'),
  tillDir: part('till', 'ui/dist'),
  assets: join(root, 'assets'),
  /** The hub's database, `%APPDATA%/erxes POS/pos.db` on Windows. */
  dataFile: join(data, 'pos.db'),
  /** What the app itself remembers between starts. */
  keptFile: join(data, 'app.json'),
  logFile: join(data, 'logs', 'pos.log'),
  dataDir: data,
  /** The computer's settings the hub's process starts with: where Windows and its folders are. */
  env: process.env,
};
