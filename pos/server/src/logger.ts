import { pino } from 'pino';
import { config } from '#/config.ts';

/** JSON logs on stdout. */
export const logger = pino({
  name: 'retail-pos',
  level: config.logLevel,
  redact: ['req.headers.authorization', '*.token'],
});
