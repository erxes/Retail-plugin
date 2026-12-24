import type { Server } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { config } from '#/config.ts';
import { useDevice } from '#/device.ts';
import { startHub } from '#/hub.ts';
import { logger } from '#/logger.ts';
import { nodeDevice } from '#/nodeDevice.ts';
import { answered, createApp } from '#/server.ts';

// The hub on Node: the Windows app runs it as a process of its own, development from the shell.

/** How often the hub looks whether the program that started it is still there. */
const PARENT_EVERY = 2000;

/**
 * How long a hub told to stop goes on with the calls it is on: a tax receipt cut off may be issued
 * and not known here. The Windows app gives it 15 s in all.
 */
const FINISH_WITHIN = 12_000;

const isRunning = (pid: number) => {
  try {
    // Signal 0 is never delivered: it only says whether the process is there.
    process.kill(pid, 0);

    return true;
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ESRCH');
  }
};

/**
 * Runs `gone` once the program that started the hub is over: an app that crashed can't stop it, and
 * the hub would keep the port and the database from the next one.
 */
const whenParentGoes = (gone: () => void) => {
  const parent = process.ppid;

  const timer = setInterval(() => {
    if (process.ppid === parent && isRunning(parent)) return;

    clearInterval(timer);
    gone();
  }, PARENT_EVERY);

  timer.unref();
};

/** Listens on the address given; refused, as when another program has the port, it fails. */
const listen = () =>
  new Promise<Server>((resolve, reject) => {
    const server = createApp().listen(config.port, config.host, (error) => {
      if (error) reject(error);
      else resolve(server);
    });
  });

const start = async () => {
  logger.level = config.logLevel;

  const device = nodeDevice({
    file: config.dataFile,
    model: config.deviceModel,
    version: config.appVersion,
  });

  useDevice(device);

  const stopSync = await startHub();
  const server = await listen();

  logger.info({ host: config.host, port: config.port }, 'POS hub is up');

  const stop = async (why: string) => {
    logger.info({ why }, 'POS hub stops');
    // It takes no new calls, and the next hub may have the port.
    server.close();
    await Promise.race([Promise.all([answered(), stopSync()]), wait(FINISH_WITHIN)]);
    device.close();
    process.exit(0);
  };

  process.once('SIGTERM', (signal) => void stop(signal));

  process.once('SIGINT', (signal) => void stop(signal));

  whenParentGoes(() => void stop('its parent is gone'));
};

start().catch((error: unknown) => {
  logger.fatal({ err: error, host: config.host, port: config.port }, 'the hub failed to start');
  process.exit(1);
});
