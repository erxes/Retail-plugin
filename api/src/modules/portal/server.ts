import { pluginOpenApi, pluginRestHandler } from '@erxes/plugin-sdk/openapi';
import { PortalRequestError, verifyPortalRequest } from '@erxes/plugin-sdk/portal';
import { onError, ORPCError } from '@orpc/server';
import { eq } from 'drizzle-orm';
import cors from 'cors';
import { Router } from 'express';
import { config, PLUGIN } from '#/config.ts';
import { withOrg } from '#/db/client.ts';
import { b2bPortals } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { portalRouter } from './router.ts';

const rest = pluginRestHandler(portalRouter, {
  interceptors: [
    onError((error) => {
      if (!(error instanceof ORPCError) || error.status >= 500)
        logger.error({ err: error }, 'portal request failed');
    }),
  ],
});

const document = pluginOpenApi(portalRouter, {
  plugin: PLUGIN,
  audience: 'portal',
  title: 'Retail B2B portal',
  version: config.version,
  server: config.publicUrl,
  prefix: '/portal/v1',
});

export const portalRoutes = () => {
  const routes = Router();
  routes.use('/portal', cors({ origin: true, credentials: false, maxAge: 600 }));
  routes.get('/api/openapi/portal.json', async (_req, res) => {
    res.json(await document);
  });
  routes.use('/portal/v1', async (req, res, next) => {
    try {
      const call = await verifyPortalRequest(
        {
          portalToken: req.header('x-portal-token'),
          authorization: req.header('authorization'),
          origin: req.header('origin'),
          ip: req.ip,
        },
        { coreUrl: config.coreUrl },
      );

      const connected = await withOrg(call.orgId, (tx) =>
        tx.select({ id: b2bPortals.id }).from(b2bPortals).where(eq(b2bPortals.id, call.portalId)),
      );

      if (connected.length === 0) {
        res
          .status(401)
          .json({ code: 'UNAUTHORIZED', message: 'This portal is not connected to Retail' });

        return;
      }

      const { matched } = await rest.handle(req, res, { prefix: '/portal/v1', context: { call } });

      if (!matched) next();
    } catch (error) {
      if (!(error instanceof PortalRequestError)) return next(error);
      res.status(error.status).json({ code: error.code, message: error.message });
    }
  });

  return routes;
};
