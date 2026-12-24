import { once } from 'node:events';
import { PERMISSIONS_EXTENSION } from '@erxes/core-contract';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';
import { loggerOptions } from '#/logger.ts';
import { createApp } from '#/server.ts';

const Route = z.object({
  operationId: z.string(),
  summary: z.string().optional(),
  [PERMISSIONS_EXTENSION]: z.array(z.string()).optional(),
});

const MemberDoc = z.object({
  paths: z.record(z.string(), z.object({ get: Route.optional(), post: Route.optional() })),
});

const PortalDoc = z.object({
  paths: z.record(
    z.string(),
    z.object({
      get: z.object({ summary: z.string() }).optional(),
      post: z.object({ summary: z.string() }).optional(),
    }),
  ),
});

let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = createApp().listen(0, () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  base = `http://127.0.0.1:${address.port}`;
});

afterAll(() => {
  server.close();
});

describe('server', () => {
  it('answers health checks', async () => {
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it('refuses procedures without a valid session token', async () => {
    const url = `${base}/api/rpc/stockDocuments/list`;

    expect((await fetch(url, { method: 'POST' })).status).toBe(401);
    expect(
      (await fetch(url, { method: 'POST', headers: { authorization: 'Bearer forged' } })).status,
    ).toBe(401);
  });

  it("refuses a job without core's token", async () => {
    const job = { jobId: 'j1', orgId: 'o1', name: 'stock.recount', attempt: 1, payload: {} };

    const response = await fetch(`${base}/api/jobs/stock.recount`, {
      method: 'POST',
      body: JSON.stringify(job),
    });

    expect(response.status).toBe(401);
  });

  it('keeps credentials out of its request logs', async () => {
    const lines: string[] = [];
    const log = pino({ ...loggerOptions, level: 'info' }, { write: (line) => lines.push(line) });
    const logged = createApp(log).listen(0);

    await once(logged, 'listening');

    const address = logged.address();

    if (!address || typeof address === 'string') throw new Error('not listening on a port');

    await fetch(`http://127.0.0.1:${address.port}/health`, {
      headers: { authorization: 'Bearer session-secret', cookie: 'sid=cookie-secret' },
    });
    logged.close();

    await vi.waitFor(() => expect(lines.join('')).toContain('request completed'));
    expect(lines.join('')).not.toMatch(/session-secret|cookie-secret/);
    expect(lines.join('')).toContain('"authorization":"[Redacted]"');
  });

  it('lets web call it from any organisation address', async () => {
    const response = await fetch(`${base}/api/rpc/stockDocuments/list`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://acme.app.erxes.io',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type',
      },
    });

    expect(response.headers.get('access-control-allow-origin')).toBe('https://acme.app.erxes.io');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
    expect(response.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('documents every route of the shop portal, with what each does', async () => {
    const doc = PortalDoc.parse(await (await fetch(`${base}/api/openapi/portal.json`)).json());

    const routes = Object.entries(doc.paths).flatMap(([path, item]) => [
      ...(item.get ? [`GET ${path}`] : []),
      ...(item.post ? [`POST ${path}`] : []),
    ]);

    expect(routes.toSorted()).toEqual([
      'GET /portal/v1/me/stores',
      'GET /portal/v1/me/stores/{storeId}',
      'GET /portal/v1/me/stores/{storeId}/account',
      'GET /portal/v1/me/stores/{storeId}/catalog',
      'GET /portal/v1/me/stores/{storeId}/categories',
      'GET /portal/v1/me/stores/{storeId}/invoices',
      'GET /portal/v1/me/stores/{storeId}/orders',
      'GET /portal/v1/me/stores/{storeId}/orders/{id}',
      'GET /portal/v1/me/stores/{storeId}/orders/{id}/receipt',
      'GET /portal/v1/me/stores/{storeId}/products/{productId}',
      'POST /portal/v1/me/stores/{storeId}/orders',
      'POST /portal/v1/me/stores/{storeId}/orders/{id}/cancel',
    ]);
    expect(
      Object.values(doc.paths).flatMap((item) =>
        [item.get, item.post].filter((route) => route && !route.summary.trim()),
      ),
    ).toEqual([]);
  });

  it('tells the assistant what each route does, which only read, and who may call them', async () => {
    const doc = MemberDoc.parse(await (await fetch(`${base}/api/openapi/member.json`)).json());
    const routes = Object.values(doc.paths).flatMap((item) => [item.get, item.post]);
    const defined = routes.filter((route) => route !== undefined);

    const readIds = Object.values(doc.paths).flatMap((item) =>
      item.get ? [item.get.operationId] : [],
    );

    expect(defined.filter((route) => !route.summary?.trim())).toEqual([]);
    expect(defined.filter((route) => !route[PERMISSIONS_EXTENSION]?.length)).toEqual([]);
    // A till password and a new till's code are the web's alone.
    expect(defined.filter((route) => route.operationId.startsWith('tillCredentials'))).toEqual([]);
    expect(readIds.toSorted()).toEqual([
      'b2bPortal.list',
      'b2bStores.get',
      'b2bStores.list',
      'catalog.list',
      'companies.byIds',
      'companies.get',
      'companies.list',
      'coupons.get',
      'coupons.list',
      'credit.get',
      'credit.list',
      'credit.moves',
      'credit.summary',
      'customers.byIds',
      'customers.get',
      'customers.list',
      'dashboard.overview',
      'dashboard.summary',
      'fulfilment.board',
      'insights.analytics',
      'insights.list',
      'me.get',
      'notes.list',
      'orders.attempts',
      'orders.get',
      'orders.list',
      'payments.list',
      'pickLists.get',
      'pickLists.list',
      'places.get',
      'places.list',
      'places.structure',
      'points.balance',
      'points.members',
      'points.moves',
      'points.rules',
      'pos.get',
      'pos.list',
      'pos.options',
      'pos.passwords',
      'posCovers.list',
      'posDevices.list',
      'priceLists.get',
      'priceLists.list',
      'prices.quote',
      'productCategories.list',
      'productPlaces.list',
      'productPlaces.where',
      'products.byIds',
      'products.get',
      'products.list',
      'receipts.list',
      'receipts.print',
      'reports.monthly',
      'reports.movement',
      'reports.sales',
      'reps.list',
      'reps.stores',
      'reps.today',
      'returns.get',
      'returns.list',
      'returns.returnable',
      'settings.get',
      'stock.balances',
      'stock.lots',
      'stock.moves',
      'stock.reservations',
      'stockDocuments.corrections',
      'stockDocuments.get',
      'stockDocuments.list',
      'trips.get',
      'trips.list',
      'trips.loadingList',
      'trips.settlement',
      'vehicles.list',
      'visits.get',
      'visits.list',
      'vouchers.get',
      'vouchers.list',
      'zones.get',
      'zones.list',
    ]);
  });
});
