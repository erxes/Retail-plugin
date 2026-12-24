import { DrizzleQueryError } from 'drizzle-orm';
import { pino } from 'pino';

/**
 * A failed query is logged with its SQL and why it failed, not with its values: the device's token
 * and buyers are among them, and a whole catalog.
 */
const err = (error: Error) =>
  pino.stdSerializers.err(
    error instanceof DrizzleQueryError
      ? new Error(`Failed query: ${error.query.slice(0, 300)}`, { cause: error.cause })
      : error,
  );

/** JSON logs on stdout in Node, on the console in a web worker. `main.ts` sets the level. */
export const logger = pino({
  name: 'retail-pos',
  redact: ['req.headers.authorization', '*.token'],
  serializers: { err },
  browser: { serialize: true },
});
