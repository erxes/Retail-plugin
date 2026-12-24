import { existsSync } from 'node:fs';
import { hostname } from 'node:os';
import { z } from 'zod';
import { logger } from '#/logger.ts';

// Development reads pos/server/.env when there is one, the shell's values winning. Read here, not
// with --env-file: watch mode would then watch this folder and restart on every pos.db write.
if (existsSync('.env')) process.loadEnvFile('.env');

/** Every setting the hub reads on Node: the Windows app gives them, or the shell. */
const Env = z.object({
  /** The app looks for a free one itself; here one that can't be had ends the hub. */
  PORT: z.coerce.number().int().min(1).max(65_535).default(3489),
  /** Where it answers: this device alone, or `0.0.0.0` for the store's other devices too. */
  HOST: z.string().min(1).default('127.0.0.1'),
  /** The SQLite file the hub keeps its POSes, catalog, orders and outbox in. */
  DATA_FILE: z.string().min(1).default('pos.db'),
  /** The built till, served at `/`. */
  UI_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** The app's version, as retail shows it beside the device. */
  APP_VERSION: z.string().min(1).max(50).default('dev'),
  /** What the device is called, as retail shows it. */
  DEVICE_MODEL: z
    .string()
    .min(1)
    .default(hostname())
    .transform((model) => model.slice(0, 100)),
});

const read = () => {
  const env = Env.safeParse(process.env);

  if (env.success) return env.data;

  logger.fatal({ problem: z.prettifyError(env.error) }, 'the hub cannot start with these settings');
  process.exit(1);
};

const env = read();

export const config = {
  port: env.PORT,
  host: env.HOST,
  dataFile: env.DATA_FILE,
  uiDir: env.UI_DIR,
  logLevel: env.LOG_LEVEL,
  appVersion: env.APP_VERSION,
  deviceModel: env.DEVICE_MODEL,
};
