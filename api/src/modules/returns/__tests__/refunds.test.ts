import { describe, expect, it } from 'vite-plus/test';
import { clientAs, companyIn, placeAt } from '#/test/member.ts';
import { BRANCH, lineOf, received, stocked } from './sales.ts';

describe('refunds', () => {
  it('refunds to credit only what the order bought on credit', async () => {
    const client = clientAs('org-returns-credit');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000);
    const companyId = await companyIn(client, 'Номин', '5123456');
    const store = await client.b2bStores.create({ companyId });

    await client.b2bStores.approve({ id: store.id, creditLimit: 100_000, creditDays: 30 });

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      companyId,
      lines: [{ productId: water, quantity: 5 }],
      payment: { cashAmount: 2000, creditAmount: 3000 },
    });

    await expect(client.credit.get({ companyId })).resolves.toMatchObject({ balance: 3000 });

    const line = (quantity: number) => [
      { orderLineId: lineOf(order, water), quantity, reason: 'unwanted' as const },
    ];

    await expect(
      client.returns.create({ orderId: order.id, refundMethod: 'credit', lines: line(4) }),
    ).rejects.toMatchObject({ code: 'CREDIT_EXCEEDED' });

    const toCredit = await client.returns.create({
      orderId: order.id,
      refundMethod: 'credit',
      lines: line(2),
    });

    await received(client, toCredit.id);
    await expect(client.credit.get({ companyId })).resolves.toMatchObject({
      balance: 1000,
      available: 99_000,
    });

    await expect(
      client.returns.create({ orderId: order.id, refundMethod: 'credit', lines: line(2) }),
    ).rejects.toMatchObject({ code: 'CREDIT_EXCEEDED' });

    const cash = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      companyId,
      lines: [{ productId: water, quantity: 1 }],
      payment: { cashAmount: 1000 },
    });

    await expect(
      client.returns.create({
        orderId: cash.id,
        refundMethod: 'credit',
        lines: [{ orderLineId: lineOf(cash, water), quantity: 1, reason: 'unwanted' }],
      }),
    ).rejects.toMatchObject({ code: 'NO_CREDIT' });
  });

  it('gives back spent points and takes earned ones in proportion', async () => {
    const client = clientAs('org-returns-points');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000);
    const { id: customerId } = await client.customers.create({ firstName: 'Болд' });

    await client.settings.set({ spendPerPoint: 100, pointValue: 10 });
    await client.points.adjust({ customerId, points: 100, note: 'Welcome' });

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      customerId,
      pointsSpent: 40,
      lines: [{ productId: water, quantity: 4 }],
      payment: { cashAmount: 3600 },
    });

    await expect(client.points.balance({ customerId })).resolves.toMatchObject({
      balance: 100 - 40 + 36,
    });

    const half = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: [{ orderLineId: lineOf(order, water), quantity: 2, reason: 'unwanted' }],
    });

    expect(half.amount).toBe(1800);

    const back = await received(client, half.id);

    expect(back.pointsTaken).toBe(18 - 20);
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({
      balance: 96 + 20 - 18,
    });

    const rest = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: [{ orderLineId: lineOf(order, water), quantity: 2, reason: 'unwanted' }],
    });

    await received(client, rest.id);
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 100 });
  });

  it('gives back only the returned share of points that paid the whole order', async () => {
    const client = clientAs('org-returns-all-points');
    await placeAt(client, BRANCH);
    const water = await stocked(client, 'WATER', 1000);
    const { id: customerId } = await client.customers.create({ firstName: 'Сараа' });

    await client.settings.set({ spendPerPoint: 100, pointValue: 10 });
    await client.points.adjust({ customerId, points: 400, note: 'Welcome' });

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: BRANCH,
      customerId,
      pointsSpent: 400,
      lines: [{ productId: water, quantity: 4 }],
      payment: {},
    });

    expect(order.total).toBe(0);

    const one = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: [{ orderLineId: lineOf(order, water), quantity: 1, reason: 'unwanted' }],
    });

    await received(client, one.id);
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 100 });
  });
});
