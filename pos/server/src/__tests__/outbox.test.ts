import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { startSync } from '#/sync/rounds.ts';
import { sell, TEA } from './coverHelpers.ts';
import { deferred } from './deferred.ts';
import { pushed } from './retailApi.ts';
import { startSuite } from './suite.ts';
import { type hub, pushAll, till } from './till.ts';

startSuite();

const sellTea = (api: ReturnType<typeof hub>) => sell(api, 'p2', { cashAmount: TEA });

describe('what retail refuses', () => {
  it('keeps an order sales refused, with why, and sends it again on demand', async () => {
    const api = await till();
    const order = await sellTea(api);

    pushed.refuse.add(order.id);
    await pushAll();

    expect((await api.sync.status()).refused).toEqual([
      { id: order.id, number: order.number, error: 'Refused by the fake' },
    ]);

    pushed.refuse.clear();
    await api.sync.now();

    expect((await api.orders.detail({ id: order.id })).syncState).toBe('synced');
  });

  it('sends the others when retail can’t read one of them, which keeps why', async () => {
    const api = await till();
    const [first, unreadable, last] = [await sellTea(api), await sellTea(api), await sellTea(api)];

    pushed.unreadable.add(unreadable.id);
    await pushAll();

    expect(pushed.orders.map((order) => order.id)).toEqual([first.id, last.id]);
    expect(await api.sync.status()).toMatchObject({
      pending: 0,
      synced: 2,
      refused: [{ id: unreadable.id, error: 'The stand-in can’t read an order' }],
    });
  });

  it('splits a push a proxy finds too big, and says so of an order too big alone', async () => {
    const api = await till();
    const sold = [];

    for (let count = 0; count < 7; count += 1) sold.push(await sellTea(api));

    pushed.most = 2;
    await pushAll();

    expect(pushed.orders.map((order) => order.id)).toEqual(sold.map((order) => order.id));
    expect(await api.sync.status()).toMatchObject({ pending: 0, synced: 7, refused: [] });

    const { id } = await sellTea(api);

    pushed.most = 0;
    await pushAll();

    expect(await api.sync.status()).toMatchObject({
      refused: [
        { id, error: 'Нэг дор илгээхэд хэт том тул erxes хүлээж авсангүй: менежертээ хэлнэ үү' },
      ],
    });
  });
});

describe('sales retail can’t judge while core is out of reach', () => {
  it('wait, and go by themselves once it is back', async () => {
    const api = await till();
    const sold = [await sellTea(api), await sellTea(api)];

    pushed.coreDown = true;
    await expect(pushAll()).rejects.toMatchObject({ code: 'BAD_GATEWAY' });
    expect(await api.sync.status()).toMatchObject({ pending: 2, refused: [] });

    pushed.coreDown = false;
    await pushAll();
    expect(pushed.orders.map((order) => order.id)).toEqual(sold.map((order) => order.id));
    expect(await api.sync.status()).toMatchObject({ pending: 0, synced: 2 });
  });
});

describe('one POS’s pushes', () => {
  it('go one at a time, whoever asks, and send each sale once', async () => {
    const { promise, resolve } = deferred();
    const api = await till();
    const first = await sellTea(api);

    pushed.held = promise;

    // The hub's own round, then the cashier's button, twice.
    const pushes = [pushAll(), api.sync.now(), api.sync.now()];

    await vi.waitFor(() => expect(pushed.orders).toHaveLength(1));

    const second = await sellTea(api);

    resolve();
    await Promise.all(pushes);

    expect(pushed.atOnce).toBe(1);
    expect(pushed.orders.map((order) => order.id)).toEqual([first.id, second.id]);
  });
});

describe('what retail refused', () => {
  it('is sent again every hour, orders and cash-ups alike', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    onTestFinished(startSync());

    const api = await till();
    const { id } = await sellTea(api);

    pushed.refuse.add(id);
    await pushAll();
    expect(await api.sync.status()).toMatchObject({ refused: [{ id }] });

    pushed.refuse.clear();
    pushed.orders = [];
    vi.advanceTimersByTime(59 * 60_000);
    await api.sync.status();
    expect(pushed.orders).toEqual([]);

    // The hourly round puts it back in the outbox, and the next push takes it.
    vi.advanceTimersByTime(60_000);
    await vi.waitFor(async () =>
      expect(await api.sync.status()).toMatchObject({ pending: 1, refused: [] }),
    );
    vi.advanceTimersByTime(30_000);
    await vi.waitFor(() => expect(pushed.orders).toMatchObject([{ id }]));
  });
});
