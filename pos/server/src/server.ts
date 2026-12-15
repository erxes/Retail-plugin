import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { config } from '#/config.ts';
import { logger } from '#/logger.ts';
import { router } from '#/router.ts';

const rpc = new RPCHandler(router, {
  interceptors: [
    // The retail API out of reach is the shop's internet, not a fault of the hub's.
    onError((error) => {
      if (!(error instanceof ORPCError)) logger.error({ err: error }, 'hub request failed');
      else if (error.status >= 500) logger.warn({ err: error }, error.message);
    }),
  ],
});

/** The hub: the till's API at /rpc and its pages; requests log to `log` (tests pass their own). */
export const createApp = (log = logger) => {
  const app = express();

  app.disable('x-powered-by');
  app.use(pinoHttp({ logger: log }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/rpc', async (req, res, next) => {
    const { matched } = await rpc.handle(req, res, {
      prefix: '/rpc',
      context: { authorization: req.headers.authorization },
    });

    if (!matched) next();
  });

  const uiDir = config.uiDir && resolve(config.uiDir);

  if (uiDir && existsSync(join(uiDir, 'index.html'))) {
    app.use(express.static(uiDir));
    // The till routes in the browser: every other page is its index.html.
    app.get('/{*path}', (_req, res) => {
      res.sendFile(join(uiDir, 'index.html'));
    });
  }

  return app;
};
