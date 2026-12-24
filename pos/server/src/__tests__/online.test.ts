import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CODE, devices, erxes, pushed, RETAIL_URL } from './retailApi.ts';
import { startSuite } from './suite.ts';
import { hub, pushAll, till } from './till.ts';

const server = startSuite();

afterEach(() => {
  vi.useRealTimers();
});

/** Past the 15 s for which the last answer is taken as still true. */
const later = () => vi.advanceTimersByTime(16_000);

describe('whether erxes answers', () => {
  it('tells the till, asking erxes at most every 15 s', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });

    const api = await till();

    expect(await api.sync.status()).toMatchObject({ connection: 'online' });

    erxes.ping = 503;

    // Devices polling at once share the last answer.
    expect(await api.sync.status()).toMatchObject({ connection: 'online' });

    later();

    expect(await api.sync.status()).toMatchObject({ connection: 'offline' });

    // A retail API from before the ping answers 404: it answered, so the till stays online.
    erxes.ping = 404;
    later();

    expect(await api.sync.status()).toMatchObject({ connection: 'online' });
  });

  it('is asked again after 15 s, though the clock was set back a day meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });

    const api = await till();

    erxes.ping = 503;
    expect(await api.sync.status()).toMatchObject({ connection: 'offline' });

    erxes.ping = 200;
    vi.setSystemTime(Date.now() - 86_400_000);
    later();

    expect(await api.sync.status()).toMatchObject({ connection: 'online' });
  });
});

/** An order paid in cash, and the cashier's cash-up with it, confirmed. */
const sellAndClose = async (api: Awaited<ReturnType<typeof till>>) => {
  const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

  await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
  await api.orders.settle({ id: order.id });

  const cover = await api.covers.fetchAmounts({ endAt: new Date() });

  await api.covers.confirm({ id: cover.id });

  return { order, cover };
};

describe('a device retail disconnected', () => {
  it('sells on, keeps what it sold waiting, and says it is disconnected', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    const api = await till();

    devices.tokens.clear();

    const { order, cover } = await sellAndClose(api);

    await expect(pushAll()).rejects.toMatchObject({ code: 'DEVICE_DISCONNECTED' });

    // Nothing was refused: it is the device retail doesn't take, not what it sold.
    expect(await api.sync.status()).toMatchObject({
      connection: 'disconnected',
      pending: 1,
      refused: [],
      coversWaiting: 1,
    });
    expect(await api.covers.detail({ id: cover.id })).toMatchObject({
      syncState: 'pending',
      syncError: null,
    });

    // The office may have sent a cash-up back, but this device can't be told: none to open.
    await expect(api.covers.reopen()).resolves.toEqual({ reopened: 0 });
    // The cashier's own sign-in still holds, so this is not said as if it had run out.
    await expect(api.sync.now()).rejects.toMatchObject({ code: 'DEVICE_DISCONNECTED' });
    await expect(api.auth.currentUser()).resolves.toMatchObject({ id: 'cashier-1' });

    // Connected again with a code, the same till sends what waited.
    await hub().configs.connect({ url: RETAIL_URL, code: CODE });
    await vi.waitFor(() => expect(pushed.covers).toHaveLength(1));

    expect(pushed.orders).toMatchObject([{ id: order.id }]);
    expect(await api.sync.status()).toMatchObject({
      connection: 'online',
      pending: 0,
      coversWaiting: 0,
    });
  });
});

// Last: it stops the stand-in for erxes.
describe('erxes out of reach', () => {
  it('is offline, not disconnected, and what is sold waits', async () => {
    const api = await till();

    server.closeAllConnections();
    server.close();
    await sellAndClose(api);

    await expect(pushAll()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(await api.sync.status()).toMatchObject({
      connection: 'offline',
      pending: 1,
      refused: [],
      coversWaiting: 1,
    });
  });
});
