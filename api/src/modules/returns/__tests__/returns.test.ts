import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { balanceOf, clientAs, placeAt } from '#/test/member.ts';
import { BRANCH, lineOf, received, stocked } from './sales.ts';

describe('returns', () => {
  it('shares a discounted total over partial returns, the last unit taking the rest', async () => {
    const client = clientAs('org-returns-partial');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000);
    const juice = await stocked(client, 'JUICE', 1000);

    await client.coupons.create({ code: 'LESS', kind: 'amount', value: 1001 });

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      couponCode: 'LESS',
      lines: [
        { productId: water, quantity: 3 },
        { productId: juice, quantity: 1 },
      ],
      payment: { cashAmount: 2999 },
    });

    const waterLine = lineOf(order, water);
    const one = { orderLineId: waterLine, quantity: 1, reason: 'unwanted' as const };
    const amounts = [];

    for (let i = 0; i < 3; i += 1) {
      const asked = await client.returns.create({
        orderId: order.id,
        refundMethod: 'cash',
        lines: [one],
      });

      amounts.push(asked.amount);
    }

    expect(amounts).toEqual([750, 750, 749]);

    await expect(
      client.returns.create({ orderId: order.id, refundMethod: 'cash', lines: [one] }),
    ).rejects.toMatchObject({ code: 'TOO_MANY', data: { orderLineIds: [waterLine] } });

    const juiceBack = await client.returns.create({
      orderId: order.id,
      refundMethod: 'card',
      lines: [{ orderLineId: lineOf(order, juice), quantity: 1, reason: 'unwanted' }],
    });

    expect(juiceBack.amount).toBe(750);
    expect(amounts.reduce((sum, amount) => sum + amount, 0) + juiceBack.amount).toBe(order.total);
  });

  it('frees what a rejected return held, and changes only a requested return', async () => {
    const client = clientAs('org-returns-steps');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000);

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      lines: [{ productId: water, quantity: 2 }],
      payment: { cashAmount: 2000 },
    });

    const orderLineId = lineOf(order, water);
    const both = [{ orderLineId, quantity: 2, reason: 'unwanted' as const }];

    const first = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: both,
    });

    await expect(
      client.returns.create({ orderId: order.id, refundMethod: 'cash', lines: both }),
    ).rejects.toMatchObject({ code: 'TOO_MANY' });

    const changed = await client.returns.update({
      id: first.id,
      refundMethod: 'card',
      note: 'One only',
      lines: [{ orderLineId, quantity: 1, reason: 'unwanted' }],
    });

    expect(changed).toMatchObject({ refundMethod: 'card', quantity: 1, amount: 1000 });
    await expect(
      client.returns.returnable({ orderId: order.id, exceptReturnId: first.id }),
    ).resolves.toEqual([
      { orderLineId, productId: water, quantity: 2, returned: 0, unitRefund: 1000 },
    ]);

    await expect(client.returns.receive({ id: first.id })).rejects.toMatchObject({
      code: 'NOT_APPROVED',
    });
    await client.returns.approve({ id: first.id });
    await expect(client.returns.approve({ id: first.id })).rejects.toMatchObject({
      code: 'DECIDED',
    });
    await expect(
      client.returns.update({ id: first.id, refundMethod: 'cash', lines: both }),
    ).rejects.toMatchObject({ code: 'NOT_REQUESTED' });
    await expect(client.returns.remove({ id: first.id })).rejects.toMatchObject({
      code: 'NOT_REQUESTED',
    });

    const rejected = await client.returns.reject({ id: first.id, rejectNote: 'Opened' });

    expect(rejected).toMatchObject({ status: 'rejected', rejectNote: 'Opened' });
    await expect(client.returns.receive({ id: first.id })).rejects.toMatchObject({
      code: 'NOT_APPROVED',
    });

    const again = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: both,
    });

    expect(again.amount).toBe(2000);
    await expect(client.returns.remove({ id: again.id })).resolves.toEqual({ id: again.id });
    await expect(client.returns.get({ id: again.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns the rest of a weighed line, however it was split', async () => {
    const client = clientAs('org-returns-weighed');
    await placeAt(client, BRANCH);
    const cheese = await stocked(client, 'CHEESE', 10_000);

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      lines: [{ productId: cheese, quantity: 0.3 }],
      payment: { cashAmount: 3000 },
    });

    const orderLineId = lineOf(order, cheese);

    const part = (quantity: number) =>
      client.returns.create({
        orderId: order.id,
        refundMethod: 'cash',
        lines: [{ orderLineId, quantity, reason: 'unwanted' }],
      });

    await expect(part(0.1)).resolves.toMatchObject({ amount: 1000 });
    await expect(part(0.2)).resolves.toMatchObject({ amount: 2000 });
  });

  it('refuses a quantity finer than the order keeps', async () => {
    const client = clientAs('org-returns-fine');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1_000_000);

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      lines: [{ productId: water, quantity: 1 }],
      payment: { cashAmount: 1_000_000 },
    });

    await expect(
      client.returns.create({
        orderId: order.id,
        refundMethod: 'cash',
        lines: [{ orderLineId: lineOf(order, water), quantity: 0.0004, reason: 'unwanted' }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('puts back what is fit to sell on receiving, and refuses an undelivered order', async () => {
    const client = clientAs('org-returns-restock');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000, 10);
    const milk = await stocked(client, 'MILK', 2000, 10);

    const draft = await client.orders.create({
      kind: 'rep',
      branchId: BRANCH,
      lines: [{ productId: water, quantity: 1 }],
    });

    await expect(
      client.returns.create({
        orderId: draft.id,
        refundMethod: 'cash',
        lines: [{ orderLineId: lineOf(draft, water), quantity: 1, reason: 'unwanted' }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_DELIVERED' });

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      lines: [
        { productId: water, quantity: 4 },
        { productId: milk, quantity: 3 },
      ],
      payment: { cashAmount: 10_000 },
    });

    await expect(balanceOf(client, water, BRANCH)).resolves.toMatchObject({ quantity: 6 });

    const asked = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: [
        { orderLineId: lineOf(order, water), quantity: 2, reason: 'wrong_item' },
        { orderLineId: lineOf(order, milk), quantity: 1, reason: 'expired' },
      ],
    });

    expect(asked.lines.map((line) => line.restock)).toEqual([true, false]);
    await expect(balanceOf(client, water, BRANCH)).resolves.toMatchObject({ quantity: 6 });

    const done = await received(client, asked.id);

    expect(done).toMatchObject({
      status: 'received',
      amount: 4000,
      receivedBy: 'user-org-returns-restock',
      checkedAt: null,
    });
    // Settled, the goods are on their way back: nobody sells them until a keeper counts them in.
    await expect(balanceOf(client, water, BRANCH)).resolves.toMatchObject({
      quantity: 6,
      coming: 2,
    });

    const counted = await client.returns.checkIn({ id: asked.id });

    expect(counted.lines.map((line) => [line.restocked, line.damaged, line.missing])).toEqual([
      [2, 0, 0],
      [0, 1, 0],
    ]);
    await expect(client.returns.checkIn({ id: asked.id })).rejects.toMatchObject({
      code: 'NOT_RECEIVED',
    });
    await expect(balanceOf(client, water, BRANCH)).resolves.toMatchObject({
      quantity: 8,
      coming: 0,
    });
    await expect(balanceOf(client, milk, BRANCH)).resolves.toMatchObject({ quantity: 7 });
    await expect(client.returns.reject({ id: asked.id })).rejects.toMatchObject({
      code: 'DECIDED',
    });
    await expect(client.orders.return({ id: order.id })).rejects.toMatchObject({
      code: 'HAS_RETURNS',
    });
  });

  it('checks the permission of each step and keeps organisations apart', async () => {
    const owner = clientAs('org-returns-access');
    await placeAt(owner, BRANCH);
    const water = await stocked(owner, 'WATER', 1000);

    const order = await owner.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      lines: [{ productId: water, quantity: 1 }],
      payment: { cashAmount: 1000 },
    });

    const lines = [{ orderLineId: lineOf(order, water), quantity: 1, reason: 'unwanted' as const }];
    const cashier = clientAs('org-returns-access', [PERMISSIONS.orderView, PERMISSIONS.orderSell]);
    const viewer = clientAs('org-returns-access', [PERMISSIONS.orderView]);

    await expect(
      viewer.returns.create({ orderId: order.id, refundMethod: 'cash', lines }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const asked = await cashier.returns.create({ orderId: order.id, refundMethod: 'cash', lines });

    await expect(cashier.returns.approve({ id: asked.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(viewer.returns.list({})).resolves.toMatchObject({ data: [{ id: asked.id }] });

    const stranger = clientAs('org-returns-stranger');
    await placeAt(stranger, BRANCH);

    await expect(stranger.returns.list({})).resolves.toMatchObject({ data: [], totalCount: 0 });
    await expect(stranger.returns.get({ id: asked.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(stranger.returns.approve({ id: asked.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      stranger.returns.create({ orderId: order.id, refundMethod: 'cash', lines }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
