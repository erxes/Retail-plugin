import {
  bearerOf,
  verifyCoreJob,
  verifyCoreTransfer,
  verifyPluginCall,
  verifyPluginSession,
} from '@erxes/plugin-sdk';
import { pluginOpenApi, pluginRestHandler } from '@erxes/plugin-sdk/openapi';

import { onError, ORPCError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/node';
import cors from 'cors';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { config, PLUGIN } from '#/config.ts';
import { manifest } from '#/manifest.ts';
import { runJob } from '#/jobs.ts';
import { logger } from '#/logger.ts';
import { router, webRouter } from '#/router.ts';
import { posClientRoutes } from '#/modules/pos/client/routes.ts';
import { SETUP_PATH } from '#/modules/pos/setup/codes.ts';
import { setupPage } from '#/modules/pos/setup/page.ts';
import { portalRoutes } from '#/modules/portal/server.ts';
import { exportOpening, importOpening, OPENING_STOCK } from '#/modules/stock/opening.ts';

const logFailure = (error: unknown) => {
  if (!(error instanceof ORPCError) || error.status >= 500) logger.error(error);
};

const rpc = new RPCHandler(webRouter, { interceptors: [onError(logFailure)] });
const rest = pluginRestHandler(router, { interceptors: [onError(logFailure)] });

const memberDoc = pluginOpenApi(router, {
  plugin: PLUGIN,
  audience: 'member',
  title: manifest.title,
  version: manifest.version,
  description: manifest.description,
  server: `${config.publicUrl}/api`,
  prefix: '/v1',
});

const memberOf = async (authorization: string | undefined) => {
  const token = bearerOf(authorization);

  if (!token) return null;

  const options = { coreUrl: config.coreUrl, plugin: PLUGIN };

  return verifyPluginSession(token, options)
    .catch(() => verifyPluginCall(token, options))
    .catch(() => null);
};

export const createApp = (log = logger) => {
  const app = express();

  app.disable('x-powered-by');
  // The proxies in front, on private addresses, say who calls: `req.ip` for portals and limits.
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.use(pinoHttp({ logger: log }));
  app.use(
    ['/api/rpc', '/api/v1', '/api/openapi', '/ui'],
    cors({ origin: true, credentials: false, maxAge: 600 }),
  );

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use(portalRoutes());
  app.use('/pos-client', posClientRoutes());
  app.get(SETUP_PATH, setupPage);

  app.get('/api/openapi/member.json', async (_req, res) => {
    res.json(await memberDoc);
  });

  for (const [prefix, handler] of [
    ['/api/rpc', rpc],
    ['/api/v1', rest],
  ] as const) {
    app.use(prefix, async (req, res, next) => {
      const member = await memberOf(req.headers.authorization);

      if (!member) {
        res.status(401).json({ message: 'Send a session token for this plugin from core' });

        return;
      }

      const { matched } = await handler.handle(req, res, { prefix, context: { member } });

      if (!matched) next();
    });
  }

  app.post('/api/jobs/:name', express.text({ type: '*/*' }), async (req, res) => {
    const body = typeof req.body === 'string' ? req.body : '';

    const job = await verifyCoreJob(req.headers.authorization, body, {
      coreUrl: config.coreUrl,
      plugin: PLUGIN,
    }).catch(() => null);

    if (!job) {
      res.sendStatus(401);

      return;
    }

    await runJob(job);
    res.sendStatus(204);
  });

  // Core's import and export: a page of opening stock to export, a batch to check or stock.
  app.post(
    '/api/transfer/:kind',
    express.text({ type: '*/*', limit: '20mb' }),
    async (req, res) => {
      const body = typeof req.body === 'string' ? req.body : '';

      const request = await verifyCoreTransfer(req.headers.authorization, body, {
        coreUrl: config.coreUrl,
        plugin: PLUGIN,
      }).catch(() => null);

      if (!request || request.type !== OPENING_STOCK) {
        res.sendStatus(request ? 404 : 401);

        return;
      }

      if (request.kind === 'export') {
        res.json(await exportOpening(request));

        return;
      }

      res.json({ rows: await importOpening(request) });
    },
  );

  if (config.uiDir) app.use('/ui', express.static(config.uiDir));

  return app;
};
