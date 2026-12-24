import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PosRemainders, PushOrdersAnswer } from '#/modules/pos/client/contract.ts';
import { balanceOf, clientAs, productIn, stockIn } from '#/test/member.ts';
import { serveApp } from '#/test/till.ts';
import { cutCoreOff, NOW, paidOrder, tillOf } from './shop.ts';

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

describe('a till’s push of paid orders', () => {
  it('takes a paid order off the store’s stock once, gives it back on a return, and keeps its receipts', async () => {
    const orgId = 'org-pos-hub';
    const client = clientAs(orgId);
    const { store, hub } = await tillOf(base, orgId, client);
    const milk = await productIn(client, 'milk', 300_000);

    await stockIn(client, store.branchId, [{ productId: milk, quantity: 10, unitCost: 200_000 }]);

    const sold = paidOrder('till-1', milk, 3);
    const first = await hub.parse(PushOrdersAnswer, '/orders', { orders: [sold] });
    const again = await hub.parse(PushOrdersAnswer, '/orders', { orders: [sold] });
    const retailId = first.orders[0]?.id ?? '';

    expect(again.orders[0]?.id).toBe(retailId);
    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 7 });
    await expect(client.orders.get({ id: retailId })).resolves.toMatchObject({
      kind: 'pos',
      status: 'delivered',
      branchId: store.branchId,
      total: 900_000,
      cashAmount: 900_000,
    });

    await expect(hub.parse(PosRemainders, '/remainders')).resolves.toEqual({
      remainders: [{ productId: milk, remainder: 7 }],
    });

    const returned = {
      ...sold,
      status: 'return',
      returnInfo: { cashAmount: 900_000, returnedAt: NOW },
      receipts: [
        ...sold.receipts,
        { ...sold.receipts[0], id: 'till-1-return', kind: 'return', returnOfId: 'till-1-receipt' },
      ],
    };

    await hub.parse(PushOrdersAnswer, '/orders', { orders: [returned] });

    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 10 });
    await expect(client.orders.get({ id: retailId })).resolves.toMatchObject({
      status: 'returned',
    });

    const { data } = await client.receipts.list({});
    const put = data.find((receipt) => receipt.kind === 'put');

    expect(data).toHaveLength(2);
    expect(put).toMatchObject({ status: 'success', billId: 'bill-till-1', totalAmount: 900_000 });
    expect(data.find((receipt) => receipt.kind === 'return')).toMatchObject({
      returnOfId: put?.id,
    });
  });

  it('refuses an order with a product retail lacks in the cashier’s words, and saves the rest', async () => {
    const orgId = 'org-pos-refused';
    const client = clientAs(orgId);
    const { hub } = await tillOf(base, orgId, client);
    const milk = await productIn(client, 'milk', 300_000);
    const gone = paidOrder('till-gone', 'no-such-product', 1);
    const unpaid = { ...paidOrder('till-unpaid', milk, 1), paidAt: null };
    // Postgres keeps no such letter: a failure of retail's own, whose SQL is not the cashier's.
    const broken = { ...paidOrder('till-broken', milk, 1), description: 'a\u0000b' };

    const { orders } = await hub.parse(PushOrdersAnswer, '/orders', {
      orders: [gone, unpaid, broken, paidOrder('till-ok', milk, 1)],
    });

    expect(orders).toMatchObject([
      { clientId: 'till-gone', error: 'erxes-д ийм бараа алга: milk. Менежертээ хэлнэ үү' },
      { clientId: 'till-unpaid', error: 'Төлөгдөөгүй захиалгыг erxes хүлээж авахгүй' },
      {
        clientId: 'till-broken',
        error: 'erxes энэ захиалгыг хадгалж чадсангүй: менежертээ хэлнэ үү',
      },
      { clientId: 'till-ok' },
    ]);
    expect(orders.map((order) => order.id !== undefined)).toEqual([false, false, false, true]);
  });

  it('fails a push whole while core is out of reach, and takes it once core is back', async () => {
    const orgId = 'org-pos-core-down';
    const client = clientAs(orgId);
    const { store, hub } = await tillOf(base, orgId, client);
    const milk = await productIn(client, 'milk', 300_000);

    await stockIn(client, store.branchId, [{ productId: milk, quantity: 10, unitCost: 200_000 }]);

    const sold = { orders: [paidOrder('till-a', milk, 1), paidOrder('till-b', milk, 2)] };
    const reachCore = cutCoreOff();

    await expect(hub.call('/orders', sold)).resolves.toMatchObject({ status: 503 });
    reachCore();

    const { orders } = await hub.parse(PushOrdersAnswer, '/orders', sold);

    expect(orders.map((order) => order.error)).toEqual([undefined, undefined]);
    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 7 });
  });

  it('makes one order of one sent twice at the same moment, and answers both with it', async () => {
    const orgId = 'org-pos-twice';
    const client = clientAs(orgId);
    const { store, hub } = await tillOf(base, orgId, client);
    const milk = await productIn(client, 'milk', 300_000);

    await stockIn(client, store.branchId, [{ productId: milk, quantity: 100, unitCost: 200_000 }]);

    const sold = Array.from({ length: 10 }, (_, index) => paidOrder(`till-${index}`, milk, 1));

    // The till gave up on the first push, which still runs.
    const [first, again] = await Promise.all(
      [1, 2].map(() => hub.parse(PushOrdersAnswer, '/orders', { orders: sold })),
    );

    expect(first?.orders.every((order) => order.id)).toBe(true);
    expect(again).toEqual(first);
    await expect(balanceOf(client, milk, store.branchId)).resolves.toMatchObject({ quantity: 90 });
  });
});
