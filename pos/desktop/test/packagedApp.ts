import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { existsSync, globSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright-core';

// The app as `pnpm unpacked` or `pnpm installer` left it in release/, opened on a data folder of its
// own: never on the computer's real till.

const RELEASE = resolve(import.meta.dirname, '../release');

const BINARY = {
  darwin: 'mac*/erxes POS.app/Contents/MacOS/erxes POS',
  win32: 'win-unpacked/erxes POS.exe',
};

const findBinary = () => {
  const { platform } = process;
  const pattern = platform === 'darwin' || platform === 'win32' ? BINARY[platform] : 'linux*/*';
  const [found] = globSync(pattern, { cwd: RELEASE });

  if (!found) throw new Error('There is no packaged app: run `pnpm unpacked` first');

  return join(RELEASE, found);
};

/** A port nobody has, so a test leaves alone whatever listens on the till's usual one. */
const freePort = async () => {
  const server = createServer().listen(0, '127.0.0.1');

  await once(server, 'listening');

  const address = server.address();

  server.close();

  if (address === null || typeof address === 'string') throw new Error('No port is free');

  return address.port;
};

/** Whether a process is there: signal 0 only asks. */
export const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);

    return true;
  } catch {
    return false;
  }
};

/** A computer with the app installed: its data folder stays between starts. */
export const createComputer = async () => {
  const binary = findBinary();
  const data = mkdtempSync(join(tmpdir(), 'erxes-pos-'));
  const args = [`--user-data-dir=${data}`];

  writeFileSync(join(data, 'app.json'), JSON.stringify({ port: await freePort() }));

  return {
    /** Starts the app, opened with `link` or not. */
    start: async (link?: string) => {
      const app = await electron.launch({
        executablePath: binary,
        args: link ? [...args, link] : args,
      });

      return { app, page: await app.firstWindow() };
    },
    /** Starts it once more while it runs, as a press on its icon or a link does; its exit code. */
    startAgain: async (link?: string) => {
      const again = spawn(binary, link ? [...args, link] : args, { stdio: 'ignore' });

      await once(again, 'exit');

      return again.exitCode;
    },
    /** What a database closed as it should be leaves nothing of. */
    hasUnfinishedDatabase: () => existsSync(join(data, 'pos.db-wal')),
    throwAway: () => rmSync(data, { recursive: true, force: true, maxRetries: 10 }),
  };
};

export type Computer = Awaited<ReturnType<typeof createComputer>>;

/** The app's processes: its own, its page's, its hub's and Chromium's helpers. */
export const processesOf = (app: ElectronApplication) =>
  app.evaluate(({ app: electronApp }) =>
    electronApp.getAppMetrics().map(({ pid, name }) => ({ pid, name })),
  );

export const hubOf = async (app: ElectronApplication) =>
  (await processesOf(app)).find(({ name }) => name === 'erxes POS hub')?.pid;

/** Quits the app as its tray menu does, and waits for it to be over. */
export const quit = async (app: ElectronApplication) => {
  const over = once(app.process(), 'exit');

  await app.evaluate(({ app: electronApp }) => {
    // After this answers: the app takes the connection with it.
    setTimeout(() => electronApp.quit(), 0);
  });
  await over;
};

export type { ElectronApplication, Locator, Page };
