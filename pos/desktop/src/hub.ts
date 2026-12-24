import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { utilityProcess, type UtilityProcess } from 'electron';
import { config } from './config.ts';
import { keep, kept } from './kept.ts';
import { log, writeLog } from './log.ts';
import { comesFree, freePort } from './port.ts';

/** How long a hub that ends, or whoever else has its port, may keep it. */
const PORT_WITHIN = 4000;

/** How long a hub may take to answer: the first start on a slow computer makes its database. */
const ANSWER_WITHIN = 60_000;

/** How long it may take to end before it is stopped: a tax receipt on its way is waited for. */
const END_WITHIN = 15_000;

/** Starts that fail one after another before the cashier is told. */
const TOLD_AFTER = 3;

/** A hub that ran this long is well: its next failure is its first. */
const WELL_AFTER = 60_000;

/** Waits longer before each new try, half a minute at most. */
const pauseAfter = (failures: number) => Math.min(1000 * 2 ** (failures - 1), 30_000);

/** The address the hub listens on: this computer's own, or all of them for the store's others too. */
const hostOf = () => (kept().sharing ? '0.0.0.0' : '127.0.0.1');

/** The port the till knows, or the next free one when another program holds on to it. */
const choosePort = async (host: string) => {
  const { port } = kept();

  if (await comesFree(port, host, Date.now() + PORT_WITHIN)) return port;

  const other = await freePort(port + 1, host);

  log.warn('another program has the port: the till moves', { port, other });
  keep({ port: other });

  return other;
};

const launch = (host: string, port: number) => {
  const child = utilityProcess.fork(join(import.meta.dirname, 'hubProcess.mjs'), [config.hubFile], {
    serviceName: 'erxes POS hub',
    cwd: config.dataDir,
    stdio: 'pipe',
    env: {
      ...config.env,
      HOST: host,
      PORT: String(port),
      DATA_FILE: config.dataFile,
      UI_DIR: config.tillDir,
      // Its failures only: at `info` each request of the till is a line.
      LOG_LEVEL: 'warn',
      APP_VERSION: config.version,
      DEVICE_MODEL: config.model,
    },
  });

  child.stdout?.setEncoding('utf8').on('data', writeLog);
  child.stderr?.setEncoding('utf8').on('data', writeLog);

  return child;
};

const answers = (port: number) =>
  fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) }).then(
    (answer) => answer.ok,
    () => false,
  );

/** Whether the hub answers by `until`; no longer asked once `isOver`. */
const comesUp = async (port: number, isOver: () => boolean, until: number): Promise<boolean> => {
  if (await answers(port)) return !isOver();

  if (isOver() || Date.now() >= until) return false;

  await wait(100);

  return comesUp(port, isOver, until);
};

/** Ends a hub: it closes its database first. Answers once it is over. */
const stop = (child: UtilityProcess) =>
  new Promise<void>((resolve) => {
    const late = setTimeout(() => {
      log.warn('the hub does not end by itself');
      child.kill();
    }, END_WITHIN);

    child.once('exit', () => {
      clearTimeout(late);
      resolve();
    });
    child.postMessage('end', []);
  });

/**
 * Keeps the till's hub running: starts it again when it dies, waiting longer each time.
 * `onUp` hears each time that it answers, `onTrouble` that it does not start.
 */
export const createHub = ({ onUp, onTrouble }: { onUp: () => void; onTrouble: () => void }) => {
  let running: UtilityProcess | null = null;
  let ending: Promise<void> | null = null;
  let isWanted = false;
  let failures = 0;
  let next: NodeJS.Timeout | undefined;
  // Counts the starts and ends: a start overtaken by a later one stops where it is.
  let turn = 0;

  const fail = (facts: Record<string, unknown>) => {
    failures += 1;

    const pause = pauseAfter(failures);

    log.error('the hub is down', { ...facts, failures, pause });
    next = setTimeout(() => void start(), pause);

    if (failures >= TOLD_AFTER) onTrouble();
  };

  const run = async () => {
    turn += 1;

    const mine = turn;
    const host = hostOf();
    const port = await choosePort(host);

    if (mine !== turn) return;

    const child = launch(host, port);

    running = child;
    child.once('exit', (code) => {
      if (running !== child) return;

      running = null;
      fail({ code });
    });

    if (!(await comesUp(port, () => running !== child, Date.now() + ANSWER_WITHIN))) {
      // Its exit counts as the failure.
      if (running === child) child.kill();

      return;
    }

    log.info('the hub is up', { host, port, pid: child.pid });
    setTimeout(() => {
      if (running === child) failures = 0;
    }, WELL_AFTER);
    onUp();
  };

  const start = async () => {
    clearTimeout(next);
    isWanted = true;
    await run().catch((error: unknown) => fail({ err: error }));
  };

  const end = async () => {
    clearTimeout(next);
    isWanted = false;
    turn += 1;

    const child = running;

    running = null;

    if (child) ending = stop(child);

    await ending;
    ending = null;
  };

  return {
    start,
    /** Ends it, until it is started again. Answers once it is over. */
    end,
    /** Whether it runs, will, or is still ending: the app itself ends after it. */
    isOn: () => isWanted || ending !== null,
    /** The cashier asks for another try now. */
    again: () => {
      if (!running) void start();
    },
    /** Starts it anew, to listen elsewhere. */
    restart: async () => {
      await end();
      await start();
    },
  };
};

export type Hub = ReturnType<typeof createHub>;
