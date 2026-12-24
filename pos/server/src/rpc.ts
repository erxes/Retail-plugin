import { ORPCError } from '@orpc/server';
import { logger } from '#/logger.ts';

// What the till's calls are answered with, over HTTP (`server.ts`) and over the app's message port
// (`worker/worker.ts`) alike.

/** A header as it was sent once, or its first value. */
export const headerOf = (
  headers: Record<string, string | readonly string[] | undefined>,
  name: string,
) => {
  const value = headers[name];

  return typeof value === 'string' ? value : value?.[0];
};

/** Logs what a call failed of. Retail out of reach is the shop's internet, not a fault of the hub's. */
export const logFailure = (error: unknown) => {
  if (!(error instanceof ORPCError)) logger.error({ err: error }, 'hub request failed');
  else if (error.status >= 500) logger.warn({ err: error }, error.message);
};
