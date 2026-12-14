import { describe, expect, it } from 'vite-plus/test';
import { balanceOf, clientAs, companyIn, productIn } from '#/test/member.ts';

const march = new Date('2027-03-15T00:00:00Z');
const may = new Date('2027-05-15T00:00:00Z');

describe('purchase deliveries', () => {
  it('receives lots and shares the extra cost by value across them', async () => {
    const client = clientAs('org-po-lots');
    const milk = await productIn(client, 'milk');
    const cheese = await productIn(client, 'cheese');

    const draft = await client.purchaseOrders.create({
      supplierId: await companyIn(client, 'Dairy'),
      branchId: 'store',
      lines: [
        { productId: milk, quantity: 30, unitCost: 1000 },
        { productId: cheese, quantity: 10, unitCost: 4000 },
      ],
    });

    const order = await client.purchaseOrders.send({ id: draft.id });

    const after = await client.purchaseOrders.receive({
      id: order.id,
      extraCost: 14_000,
      lines: [
        { productId: milk, quantity: 10, lotNumber: 'M-MAR', expiresAt: march },
        { productId: milk, quantity: 20, lotNumber: 'M-MAY', expiresAt: may },
        { productId: cheese, quantity: 5, rejected: 5, rejectReason: 'damaged' },
      ],
    });

    expect(after).toMatchObject({ status: 'ordered', receivedQuantity: 35, rejectedQuantity: 5 });
    await expect(balanceOf(client, milk, 'store')).resolves.toMatchObject({
      quantity: 30,
      value: 38_400,
    });
    await expect(balanceOf(client, cheese, 'store')).resolves.toMatchObject({
      quantity: 5,
      value: 25_600,
    });

    const { items } = await client.stock.lots({});

    expect(items.map((lot) => [lot.lotNumber, lot.quantity, lot.value])).toEqual([
      ['M-MAR', 10, 12_800],
      ['M-MAY', 20, 25_600],
    ]);

    await expect(
      client.purchaseOrders.receive({ id: order.id, lines: [{ productId: cheese, quantity: 6 }] }),
    ).rejects.toMatchObject({ code: 'TOO_MANY' });

    const done = await client.purchaseOrders.receive({
      id: order.id,
      lines: [{ productId: cheese, quantity: 5 }],
    });

    expect(done.status).toBe('received');
    await expect(client.purchaseOrders.cancel({ id: order.id })).rejects.toMatchObject({
      code: 'NOT_ORDERED',
    });
    await expect(
      client.purchaseOrders.receive({ id: order.id, lines: [{ productId: cheese, quantity: 1 }] }),
    ).rejects.toMatchObject({ code: 'NOT_ORDERED' });
  });

  it('receives a delivery once when it is sent twice at the same time', async () => {
    const client = clientAs('org-po-twice');
    const milk = await productIn(client, 'milk');

    const draft = await client.purchaseOrders.create({
      supplierId: await companyIn(client, 'Dairy'),
      branchId: 'store',
      lines: [{ productId: milk, quantity: 10, unitCost: 1000 }],
    });

    await client.purchaseOrders.send({ id: draft.id });

    const delivery = { id: draft.id, lines: [{ productId: milk, quantity: 10 }] };

    const results = await Promise.allSettled([
      client.purchaseOrders.receive(delivery),
      client.purchaseOrders.receive(delivery),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(balanceOf(client, milk, 'store')).resolves.toMatchObject({ quantity: 10 });
  });
});

describe('goods turned away', () => {
  it('keeps them due until they arrive again, and never counts them as too many', async () => {
    const client = clientAs('org-po-due');
    const milk = await productIn(client, 'milk');

    const draft = await client.purchaseOrders.create({
      supplierId: await companyIn(client, 'Dairy'),
      branchId: 'store',
      lines: [{ productId: milk, quantity: 100, unitCost: 1000 }],
    });

    await client.purchaseOrders.send({ id: draft.id });

    const first = await client.purchaseOrders.receive({
      id: draft.id,
      lines: [{ productId: milk, quantity: 90, rejected: 10, rejectReason: 'damaged' }],
    });

    expect(first).toMatchObject({ status: 'ordered', receivedQuantity: 90, rejectedQuantity: 10 });

    const second = await client.purchaseOrders.receive({
      id: draft.id,
      lines: [{ productId: milk, quantity: 10, rejected: 3, rejectReason: 'damaged' }],
    });

    expect(second).toMatchObject({
      status: 'received',
      receivedQuantity: 100,
      rejectedQuantity: 13,
    });
    await expect(balanceOf(client, milk, 'store')).resolves.toMatchObject({ quantity: 100 });
  });
});
