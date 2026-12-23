import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, type Client, clientAs, sorted, storeIn } from '#/test/member.ts';
import { pickAll, type Stocked, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

const DAY_MS = 86_400_000;

/** The eBarimt jobs queued: stock goes to core by its own job. */
const jobsOf = (orgId: string) =>
  withOrg(orgId, async (tx) =>
    z
      .array(z.object({ name: z.string() }))
      .parse(
        (await tx.execute(sql`select name from test_core_jobs where name = 'ebarimt.send'`)).rows,
      ),
  );

const shippedTo = async (
  client: Client,
  at: Stocked,
  fields: Partial<Parameters<Client['orders']['create']>[0]>,
  picked: Record<string, number> = {},
) => {
  const order = await client.orders.create({
    kind: 'rep',
    branchId: at.branchId,
    lines: [
      { productId: at.water, quantity: 6 },
      { productId: at.milk, quantity: 4 },
    ],
    ...fields,
  });

  await client.orders.accept({ id: order.id });
  await pickAll(client, order.id, picked);

  return client.orders.ship({ id: order.id });
};

describe('shipping', () => {
  it('ships a ready order from its gates at what was picked, and bills it', async () => {
    const orgId = 'org-ship';
    const client = clientAs(orgId);
    const at = await stockedWarehouse(client);

    const shop = await storeIn(client, 'Хүслэн маркет', {
      creditLimit: 50_000_000,
      creditDays: 14,
    });

    const buyer = await client.customers.create({ firstName: 'Бат' });

    await client.settings.set({ ebarimt: true, spendPerPoint: 100_000 });

    const draft = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      customerId: buyer.id,
      payment: 'credit',
      lines: [{ productId: at.milk, quantity: 1 }],
    });

    await client.orders.accept({ id: draft.id });
    await expect(client.orders.ship({ id: draft.id })).rejects.toMatchObject({
      code: 'NOT_READY',
    });
    await client.orders.cancel({ id: draft.id });

    const shipped = await shippedTo(
      client,
      at,
      { companyId: shop, customerId: buyer.id, payment: 'credit' },
      { [at.water]: 5 },
    );

    const total = 5 * 780_000 + 4 * 450_000;

    expect(shipped).toMatchObject({ status: 'shipped', total, creditAmount: total, cashAmount: 0 });
    expect(shipped.paidAt).toBeInstanceOf(Date);
    expect(shipped.shippedAt).toEqual(shipped.paidAt);
    // The warehouse holds the stock; its gates are only where it is picked.
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({ quantity: 1 });
    await expect(balanceOf(client, at.milk, at.branchId)).resolves.toMatchObject({ quantity: 16 });
    await expect(client.stock.reservations({})).resolves.toMatchObject({ items: [] });
    await expect(client.receipts.list({ referenceId: shipped.id })).resolves.toMatchObject({
      data: [{ kind: 'put', number: shipped.number }],
    });
    await expect(jobsOf(orgId)).resolves.toEqual([{ name: 'ebarimt.send' }]);
    await expect(client.points.balance({ customerId: buyer.id })).resolves.toMatchObject({
      balance: Math.floor(total / 100_000),
    });

    const { data } = await client.credit.moves({ companyId: shop });

    expect(data).toMatchObject([{ reason: 'charge', amount: total, orderId: shipped.id }]);
    expect(data[0]?.dueAt?.getTime()).toBe((shipped.paidAt?.getTime() ?? 0) + 14 * DAY_MS);
    await expect(client.orders.ship({ id: shipped.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
  });

  it('charges cash on delivery to the end of the delivery day', async () => {
    const client = clientAs('org-ship-cod');
    const at = await stockedWarehouse(client);
    const shop = await storeIn(client, 'Сэлэнгэ хүнс');

    const shipped = await shippedTo(client, at, { companyId: shop, deliveryDate: '2027-03-10' });

    expect(shipped).toMatchObject({ payment: 'cod', deliveryDate: '2027-03-10' });
    await expect(client.credit.moves({ companyId: shop })).resolves.toMatchObject({
      data: [{ reason: 'charge', dueAt: new Date('2027-03-11T00:00:00+08:00') }],
    });
  });
});

describe('delivering', () => {
  it('turns the cash taken into a repayment, and refused lines into a return a keeper counts in', async () => {
    const client = clientAs('org-deliver');
    const at = await stockedWarehouse(client);
    const shop = await storeIn(client, 'Нараа', { creditLimit: 50_000_000, creditDays: 30 });
    const shipped = await shippedTo(client, at, { companyId: shop, payment: 'credit' });
    const [water] = shipped.lines;

    const delivered = await client.orders.deliver({
      id: shipped.id,
      payments: [{ method: 'cash', amount: 1_000_000 }],
      refused: [{ lineId: water?.id ?? '', quantity: 1, reason: 'damaged' }],
    });

    expect(delivered).toMatchObject({ status: 'delivered', cashAmount: 1_000_000 });
    expect(delivered.deliveredAt).toBeInstanceOf(Date);

    const [refused] = (await client.returns.list({ orderId: shipped.id })).data;

    expect(refused).toMatchObject({
      status: 'received',
      refundMethod: 'credit',
      amount: 780_000,
      quantity: 1,
      checkedAt: null,
    });
    // The refused water rides back with the driver: on its way, not for sale.
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 0,
      coming: 1,
    });
    const { lines } = await client.returns.get({ id: refused?.id ?? '' });

    await client.returns.checkIn({
      id: refused?.id ?? '',
      lines: [{ lineId: lines[0]?.id ?? '', restocked: 0, damaged: 1 }],
    });
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 0,
      coming: 0,
    });

    const { data } = await client.credit.moves({ companyId: shop });

    expect(sorted(data.map((move) => [move.reason, move.amount, move.method]))).toEqual(
      sorted([
        ['charge', shipped.total, null],
        ['repayment', -1_000_000, 'cash'],
        ['return', -780_000, null],
      ]),
    );
    await expect(client.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: shipped.total - 780_000 - 1_000_000,
    });
    await expect(client.orders.deliver({ id: shipped.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
    await expect(client.orders.return({ id: shipped.id })).rejects.toMatchObject({
      code: 'HAS_RETURNS',
    });
  });

  it('takes the whole order in cash from a buyer without credit', async () => {
    const client = clientAs('org-deliver-cash');
    const at = await stockedWarehouse(client);
    const shipped = await shippedTo(client, at, {});

    expect(shipped).toMatchObject({ payment: null, cashAmount: shipped.total, creditAmount: 0 });
    await expect(
      client.orders.deliver({
        id: shipped.id,
        payments: [{ method: 'cash', amount: shipped.total - 1 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.orders.deliver({
        id: shipped.id,
        payments: [{ method: 'cash', amount: shipped.total }],
      }),
    ).resolves.toMatchObject({ status: 'delivered' });

    const returned = await client.orders.return({ id: shipped.id });

    expect(returned.status).toBe('returned');
    expect(returned.closedAt).toBeInstanceOf(Date);
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({ quantity: 6 });
  });
});
