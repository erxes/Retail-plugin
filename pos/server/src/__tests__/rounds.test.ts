import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { db } from '#/db/client.ts';
import { orders, poses } from '#/db/schema.ts';
import { startSync } from '#/sync/rounds.ts';
import { deferred } from './deferred.ts';
import { answer, pushed, RETAIL_URL, stock } from './retailApi.ts';
import { config } from './retailConfig.ts';
import { startSuite } from './suite.ts';
import { hub, till } from './till.ts';

startSuite();

let stop: () => Promise<void>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  stop = startSync();
});

afterEach(async () => {
  await stop();
  vi.useRealTimers();
});

/** Another POS on this device, with a sale to send to a retail that no longer takes its token. */
const addDisconnected = async () => {
  const now = new Date();

  await db.insert(poses).values({
    id: 'pos-2',
    name: 'Closed shop',
    retailUrl: RETAIL_URL,
    token: 'gone',
    config: { ...config(), pos: { ...config().pos, id: 'pos-2' } },
    pulledAt: now,
  });
  await db.insert(orders).values({
    id: 'order-of-pos-2',
    posId: 'pos-2',
    number: '20261224_0001',
    status: 'complete',
    paidAt: now,
    createdAt: now,
    updatedAt: now,
    syncState: 'pending',
  });
};

const sellTea = async (api: Awaited<ReturnType<typeof till>>) => {
  const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

  await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });

  return api.orders.settle({ id: order.id });
};

describe('the hub’s own rounds', () => {
  it('send what was sold every 30 s, though another POS on the device is cut off', async () => {
    const api = await till();

    await addDisconnected();

    const first = await sellTea(api);

    vi.advanceTimersByTime(29_000);
    expect(pushed.orders).toEqual([]);

    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => expect(pushed.orders).toMatchObject([{ id: first.id }]));

    // The round before is over, so the next one comes in its turn.
    const second = await sellTea(api);

    vi.advanceTimersByTime(30_000);
    await vi.waitFor(() =>
      expect(pushed.orders).toMatchObject([{ id: first.id }, { id: second.id }]),
    );
  });

  it('never overlap, though one POS fails at once while another is slow', async () => {
    const { promise, resolve } = deferred();
    const api = await till();

    await addDisconnected();

    const order = await sellTea(api);

    pushed.held = promise;
    vi.advanceTimersByTime(30_000);
    await vi.waitFor(() => expect(pushed.orders).toHaveLength(1));

    vi.advanceTimersByTime(90_000);
    await api.sync.status();
    resolve();
    await vi.waitFor(async () =>
      expect(await api.orders.detail({ id: order.id })).toMatchObject({ syncState: 'synced' }),
    );

    expect(pushed.orders).toHaveLength(1);
  });

  it('bring the config that changed in erxes, and the stock', async () => {
    const showing = { showRemainder: true, configRevision: 1 };

    stock.set('p1', 5);

    const api = await till({ showRemainder: true });

    stock.set('p1', 9);
    answer.body = { ...config('Renamed till'), pos: { ...config('Renamed till').pos, ...showing } };
    answer.revision = 1;

    vi.advanceTimersByTime(60_000);

    await vi.waitFor(async () => {
      expect(await hub().configs.list()).toMatchObject([{ name: 'Renamed till' }]);
      expect(await api.remainders.list()).toMatchObject({
        items: [{ productId: 'p1', remainder: 9 }],
      });
    });
  });

  it('end when the hub stops', async () => {
    const api = await till();

    await sellTea(api);
    await stop();
    vi.advanceTimersByTime(120_000);

    expect(await api.sync.status()).toMatchObject({ pending: 1, synced: 0 });
  });
});
