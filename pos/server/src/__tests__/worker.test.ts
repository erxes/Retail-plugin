import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vite-plus/test';
import { config } from '#/config.ts';
import { logger } from '#/logger.ts';
import { deferred } from './deferred.ts';
import { newApp, startWorker } from './app.ts';
import { posApi, startPosApi, TAXPAYER } from './posApi.ts';
import {
  answer,
  CODE,
  devices,
  pushed,
  resetRetailApi,
  RETAIL_URL,
  startRetailApi,
} from './retailApi.ts';
import { config as retailConfig, PASSWORD } from './retailConfig.ts';

// The hub as the Android app runs it. In a tablet the worker has these globals to itself; here they
// are put back for the tests after.

const { fetch } = globalThis;
const timeout = AbortSignal.timeout.bind(AbortSignal);
const retail = startRetailApi();
const open: (() => Promise<void>)[] = [];

beforeAll(() => {
  logger.level = config.logLevel;
  // The hub's own rounds never come due.
  vi.useFakeTimers({ toFake: ['setInterval'] });
});

beforeEach(resetRetailApi);

afterEach(async () => {
  for (const close of open.splice(0)) await close();
});

afterAll(() => {
  vi.useRealTimers();
  globalThis.fetch = fetch;
  AbortSignal.timeout = timeout;
  retail.close();
});

const start = (app = newApp()) => {
  const worker = startWorker(app);

  open.push(worker.close);

  return { ...worker, app };
};

/** The hub in the app, connected to the POS with a cashier signed in. */
const startTill = async () => {
  const { till, session, app } = start();

  await till.configs.connect({ url: RETAIL_URL, code: CODE });

  const { token } = await till.auth.login({
    posId: 'pos-1',
    email: 'cashier@shop.test',
    password: PASSWORD,
  });

  session.token = token;

  return { till, app };
};

describe('the hub in the Android app', () => {
  it('connects, signs a cashier in, sells, and sends the sale, all through the app', async () => {
    const { till, app } = await startTill();

    expect(devices.asked).toMatchObject([
      { platform: 'android', model: 'Test tablet', version: '2.0.0' },
    ]);
    expect(await till.auth.currentUser()).toMatchObject({ id: 'cashier-1' });

    const order = await till.orders.save({ items: [{ productId: 'p1', quantity: 2 }] });

    await till.orders.addPayment({ id: order.id, cashAmount: 1_700_000 });

    const paid = await till.orders.settle({ id: order.id });

    expect(paid).toMatchObject({ totalAmount: 1_700_000, items: [{ name: 'p1 - Latte' }] });
    // Dates come over the port as dates.
    expect(paid.paidAt).toBeInstanceOf(Date);

    await till.sync.now();

    expect(pushed.orders).toMatchObject([{ id: order.id, totalAmount: 1_700_000 }]);
    expect(await till.sync.status()).toMatchObject({ connection: 'online', synced: 1 });

    // The app gives each call up when the hub does.
    const limits = app.asked.map(({ url, timeoutMs }) => [url.split('/pos-client')[1], timeoutMs]);

    expect(limits).toContainEqual(['/orders', 30_000]);
    expect(limits).toContainEqual(['/ping', 5000]);
  });

  it('issues tax receipts at the shop’s PosAPI, which gets 30 s to answer', async () => {
    const shop = await startPosApi();
    const base = retailConfig();

    onTestFinished(shop.close);
    answer.body = {
      ...base,
      pos: { ...base.pos, issueEbarimt: true },
      ebarimt: { ...TAXPAYER, posApiUrl: shop.url },
    };

    const { till, app } = await startTill();
    const { id } = await till.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await till.orders.addPayment({ id, cashAmount: 400_000 });
    await till.orders.settle({ id });

    expect(posApi.puts).toHaveLength(1);
    expect(app.asked).toContainEqual(
      expect.objectContaining({ url: `${shop.url}/rest/receipt`, timeoutMs: 30_000 }),
    );

    // Android says in its own words that no program answers there: nothing was issued.
    app.http = () => Promise.reject(new Error('Failed to connect to /192.168.1.5:7080'));

    const next = await till.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await till.orders.addPayment({ id: next.id, cashAmount: 400_000 });
    await till.orders.settle({ id: next.id });
    expect(await till.receipts.ofOrder({ orderId: next.id })).toMatchObject([
      { status: 'failed', sentAt: null },
    ]);
  });

  it('refuses a call without a session, as over HTTP', async () => {
    const { till } = start();

    await expect(till.auth.currentUser()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('takes an order’s lines with it, which Android’s SQLite doesn’t do by itself', async () => {
    const { till } = await startTill();
    const items = [{ id: 'line-1', productId: 'p2', quantity: 1 }];
    const order = await till.orders.save({ items });

    await till.orders.cancel({ id: order.id });

    // A line left behind would still have the id.
    await expect(till.orders.save({ items })).resolves.toMatchObject({ items: [{ id: 'line-1' }] });
  });

  it('streams each change to the till as it happens', async () => {
    const { till } = await startTill();
    const changes = await till.orders.watch();
    const next = changes.next();
    const order = await till.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await expect(next).resolves.toMatchObject({ value: { orderId: order.id, kind: 'order' } });
    await changes.return(undefined);
  });
});

describe('the hub’s start', () => {
  it('holds the calls that came before it', async () => {
    const { promise, resolve } = deferred();
    const answered = vi.fn<() => void>();
    const { till } = start({ ...newApp(), open: () => promise });
    const list = till.configs.list().finally(answered);

    await new Promise((done) => setTimeout(done, 50));
    expect(answered).not.toHaveBeenCalled();

    resolve();
    await expect(list).resolves.toEqual([]);
  });

  it('says to every call why it failed', async () => {
    const { till } = start({
      ...newApp(),
      open: () => Promise.reject(new Error('disk I/O error')),
    });

    const failed = { code: 'INTERNAL_SERVER_ERROR', message: 'Касс нээгдсэнгүй: disk I/O error' };

    await expect(till.configs.list()).rejects.toMatchObject(failed);
    await expect(till.configs.list()).rejects.toMatchObject(failed);
  });

  it.each(['{"p1":4.5}', '[[true]]', 'null'])('takes %s for no rows', async (rows) => {
    const { till } = start({ ...newApp(), rows: () => rows });

    await expect(till.configs.list()).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });
});

const callSlowly = (signal: AbortSignal) => globalThis.fetch('http://slow.test/', { signal });

describe('the network through the app', () => {
  it('fails as fetch does when the app can’t reach a place', async () => {
    const { app, till } = await startTill();

    app.http = () => Promise.reject(new Error('Unable to resolve host'));

    await expect(globalThis.fetch('http://nowhere.test/')).rejects.toThrow(TypeError);
    expect(await till.sync.status()).toMatchObject({ connection: 'offline' });
  });

  it('gives a call up once its signal does, whatever the app does', async () => {
    const { app } = start();
    const leaving = new AbortController();

    app.http = () => new Promise(() => undefined);

    setTimeout(() => leaving.abort(), 10);

    await expect(callSlowly(leaving.signal)).rejects.toMatchObject({ name: 'AbortError' });
    // Given up before it began, it is never made.
    await expect(callSlowly(leaving.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(app.asked).toHaveLength(1);

    await expect(callSlowly(AbortSignal.timeout(20))).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    expect(app.asked).toMatchObject([{ url: 'http://slow.test/' }, { timeoutMs: 20 }]);
  });

  it('answers with no body where there is none', async () => {
    const { app } = start();

    app.http = () => Promise.resolve(new Response(null, { status: 204 }));

    await expect(globalThis.fetch('http://empty.test/')).resolves.toMatchObject({
      status: 204,
      body: null,
    });
  });
});
