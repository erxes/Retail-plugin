import { describe, expect, it } from 'vite-plus/test';
import { deferred } from './deferred.ts';
import { erxes, stock } from './retailApi.ts';
import { config, user } from './retailConfig.ts';
import { startSuite } from './suite.ts';
import { pushAll, signIn, till } from './till.ts';

startSuite();

const sell = (api: Awaited<ReturnType<typeof till>>, quantity: number) =>
  api.orders.save({ type: 'take', items: [{ productId: 'p1', quantity }] });

describe('remainders', () => {
  it('keeps the store’s stock from retail', async () => {
    const api = await till();

    expect(await api.remainders.list()).toEqual({ fetchedAt: null, items: [] });

    stock.set('p1', 5);

    const { count, fetchedAt } = await api.remainders.refetch();

    expect(count).toBe(1);
    expect(await api.remainders.list()).toEqual({
      fetchedAt,
      items: [{ productId: 'p1', remainder: 5 }],
    });
  });

  it('keeps a store’s stock however many products it has', async () => {
    const api = await till();

    for (let index = 0; index < 12_000; index += 1) stock.set(`many-${index}`, index);

    expect(await api.remainders.refetch()).toMatchObject({ count: 12_000 });
    expect((await api.remainders.list()).items).toHaveLength(12_000);
  });

  it('has what retail says at each fetch: what is new, changed and gone', async () => {
    const api = await till();

    stock.set('stays', 7).set('sells', 5).set('goes', 2.5);
    await api.remainders.refetch();

    stock.set('sells', 4).set('comes', 1.25).delete('goes');
    await api.remainders.refetch();

    const { items } = await api.remainders.list();

    expect(new Map(items.map((item) => [item.productId, item.remainder]))).toEqual(
      new Map([
        ['stays', 7],
        ['sells', 4],
        ['comes', 1.25],
      ]),
    );
  });

  it('takes a paid order off the kept stock', async () => {
    const api = await till();

    stock.set('p1', 5);
    await api.remainders.refetch();

    const order = await sell(api, 2);

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });

    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 3 }],
    });
  });

  it('counts what retail hasn’t had yet against the stock it fetches', async () => {
    const api = await till();

    stock.set('p1', 5);
    await api.remainders.refetch();

    const order = await sell(api, 2);

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });

    // Retail hasn't the sale yet: its stock is still 5, so the hub keeps 3.
    await api.remainders.refetch();
    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 3 }],
    });

    await pushAll();
    stock.set('p1', 3);
    await api.remainders.refetch();
    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 3 }],
    });
  });

  it('takes off a sale retail got while its stock was being read', async () => {
    const { promise, resolve } = deferred();
    const api = await till({ checkRemainder: true });

    stock.set('p1', 1);
    await api.remainders.refetch();
    erxes.stockHeld = promise;

    // The hub's minute: the stock is asked for, and the last one is sold and pushed meanwhile.
    const fetching = api.remainders.refetch();
    const order = await sell(api, 1);

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });
    await pushAll();
    expect(await api.sync.status()).toMatchObject({ synced: 1 });
    resolve();
    await fetching;

    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 0 }],
    });
    await expect(sell(api, 1)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('sells the last of goods sold by weight, counted to the gram', async () => {
    const api = await till({ checkRemainder: true });

    stock.set('p1', 0.3);
    await api.remainders.refetch();

    const order = await sell(api, 0.2);

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });

    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 0.1 }],
    });
    await expect(sell(api, 0.101)).rejects.toMatchObject({
      message: 'Үлдэгдэл хүрэхгүй байна (Latte: үлдэгдэл 0.1)',
    });
    await expect(sell(api, 0.1)).resolves.toBeTruthy();
  });

  it('puts a returned sale back on the kept stock', async () => {
    const base = config();

    const api = await till(
      {},
      { users: [...base.users, user('admin-1', 'admin@shop.test', true)] },
    );

    stock.set('p1', 5);
    await api.remainders.refetch();

    const order = await sell(api, 2);

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });

    const admin = await signIn('admin@shop.test');

    await admin.orders.return({ id: order.id, cashAmount: order.totalAmount });
    expect(await api.remainders.list()).toMatchObject({
      items: [{ productId: 'p1', remainder: 5 }],
    });
  });

  it('sells no more than the stock when the POS checks it', async () => {
    const api = await till({ checkRemainder: true });

    stock.set('p1', 1);
    await api.remainders.refetch();

    await expect(sell(api, 2)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(sell(api, 1)).resolves.toMatchObject({ totalAmount: 850_000 });
    // Retail answers only what the store has: a product left out has none.
    await expect(
      api.orders.save({ type: 'take', items: [{ productId: 'p2', quantity: 1 }] }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('holds an open order’s goods against other orders, not against itself', async () => {
    const api = await till({ checkRemainder: true });

    stock.set('p1', 3);
    await api.remainders.refetch();

    const held = await sell(api, 3);

    expect(await api.remainders.list({})).toMatchObject({
      items: [{ productId: 'p1', remainder: 0 }],
    });
    expect(await api.remainders.list({ orderId: held.id })).toMatchObject({
      items: [{ productId: 'p1', remainder: 3 }],
    });
    await expect(sell(api, 1)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      api.orders.save({ id: held.id, type: 'take', items: [{ productId: 'p1', quantity: 2 }] }),
    ).resolves.toMatchObject({ totalAmount: 1_700_000 });
    await expect(sell(api, 1)).resolves.toMatchObject({ totalAmount: 850_000 });
  });

  it('doesn’t check a category the POS excludes, nor a POS that doesn’t check', async () => {
    stock.set('p1', 0);

    const excluded = await till({ checkRemainder: true, checkExcludeCategoryIds: ['cat-1'] });

    await excluded.remainders.refetch();
    await expect(sell(excluded, 1)).resolves.toBeTruthy();

    const unchecked = await till();

    await expect(sell(unchecked, 1)).resolves.toBeTruthy();
  });
});
