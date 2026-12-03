import { LOG_REDACT } from '@erxes/plugin-sdk/logger';
import { pino, type LoggerOptions } from 'pino';
import { config, PLUGIN } from '#/config.ts';

export const loggerOptions: LoggerOptions = {
  name: PLUGIN,
  level: config.logLevel,
  redact: LOG_REDACT,
};

export const logger = pino(loggerOptions);
