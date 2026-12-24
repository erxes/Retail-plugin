import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/message-port';
import { useDevice } from '#/device.ts';
import { startHub } from '#/hub.ts';
import { logger } from '#/logger.ts';
import { router } from '#/router.ts';
import { headerOf, logFailure } from '#/rpc.ts';
import { appOver } from './app.ts';
import type { HubStart } from './messages.ts';

// The hub in the Android app: a web worker of the till's page. It has no network or files of its
// own, so the page passes its calls on to the app, and the till's calls to it (`messages.ts`).

/**
 * Starts the hub in this worker and answers the till over `rpc`. A call made before the hub is up
 * waits for it; when the hub can't start, every call says why.
 */
export const serveWorker = ({ rpc, app, ...about }: HubStart) => {
  const { fetch, timeout, ...database } = appOver(app);

  useDevice({ ...about, ...database });
  globalThis.fetch = fetch;
  AbortSignal.timeout = timeout;

  const started = startHub().catch((error: unknown) => {
    logger.fatal({ err: error }, 'the hub failed to start');

    throw new ORPCError('INTERNAL_SERVER_ERROR', {
      message: `Касс нээгдсэнгүй: ${error instanceof Error ? error.message : String(error)}`,
      cause: error,
    });
  });

  // Each call says it; with none waiting yet it is no fault of its own.
  started.catch(() => undefined);

  const handler = new RPCHandler(router, {
    interceptors: [
      onError(logFailure),
      async (call) => {
        await started;

        const authorization = headerOf(call.request.headers, 'authorization');

        return call.next({ ...call, context: { authorization, onDevice: true } });
      },
    ],
  });

  handler.upgrade(rpc, { context: { authorization: undefined, onDevice: true } });
  rpc.start();
};
