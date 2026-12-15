import { existsSync } from 'node:fs';
import { z } from 'zod';

// Development reads pos/server/.env when there is one, the shell's values winning. Read here, not
// with --env-file: watch mode would then watch this folder and restart on every pos.db write.
if (existsSync('.env')) process.loadEnvFile('.env');

/** Every setting the hub reads. Nothing else touches `process.env`. */
const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3489),
  /** The retail API the hub syncs with, where `/pos-client` is. */
  RETAIL_URL: z.url({ protocol: /^https?$/ }),
  /** The libSQL database the hub keeps its POSes, menu, orders and outbox in. */
  DATA_URL: z.string().min(1).default('file:pos.db'),
  /** The built till UI, served at `/` (the image sets it). */
  UI_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const env = Env.parse(process.env);

export const config = {
  port: env.PORT,
  retailUrl: env.RETAIL_URL.replace(/\/+$/, ''),
  dataUrl: env.DATA_URL,
  uiDir: env.UI_DIR,
  logLevel: env.LOG_LEVEL,
};
