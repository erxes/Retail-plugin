import { z } from 'zod';

export const PLUGIN = 'retail';

const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3399),
  DATA_URL: z.url(),
  CORE_URL: z.url(),
  PLUGIN_SECRET: z.string().min(32),
  PUBLIC_URL: z.url().default('http://localhost:3399'),
  UI_ENTRY_URL: z.url().optional(),
  UI_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  VERSION: z.string().default('0.1.0'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
});

const env = Env.parse(process.env);

export const config = {
  port: env.PORT,
  dataUrl: env.DATA_URL,
  coreUrl: env.CORE_URL,
  pluginSecret: env.PLUGIN_SECRET,
  publicUrl: env.PUBLIC_URL.replace(/\/+$/, ''),
  uiEntryUrl: env.UI_ENTRY_URL ?? `${env.PUBLIC_URL.replace(/\/+$/, '')}/ui/remoteEntry.js`,
  uiDir: env.UI_DIR,
  logLevel: env.LOG_LEVEL,
  version: env.VERSION,
  tracing: Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT),
};
