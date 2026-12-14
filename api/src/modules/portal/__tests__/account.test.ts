import { describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { type Client, clientAs, storeIn } from '#/test/member.ts';
import { grantShop, shopperAs } from '#/test/portal.ts';
import { acceptedOrder, type Depot, depot } from '#/test/warehouse.ts';

fakeCore();

const shipped = async (
  client: Client,
  at: Depot,
  companyId: string,
  quantity: number,
  terms: { payment: 'credit' | 'cod'; date?: string },
) => {
  const order = await acceptedOrder(
    client,
    at,
    { companyId, lines: [{ productId: at.water, quantity }] },
    terms,
  );

  return client.orders.ship({ id: order.id });
};

describe('a shop’s account', () => {
  it('lists its invoices with what is paid of each, the first due paid first, and its next payment', async () => {
    const orgId = 'org-portal-account';
    const client = clientAs(orgId);
    const at = await depot(client);
    const shop = await storeIn(client, 'Сэлэнгэ хүнс', { creditLimit: 50_000_000, creditDays: 14 });
    const storeId = await grantShop(client, orgId, { companyId: shop, customerId: 'owner-1' });
    const shopper = shopperAs(orgId, 'owner-1');
    const first = await shipped(client, at, shop, 24, { payment: 'credit' });
    const second = await shipped(client, at, shop, 48, { payment: 'credit' });
    const late = await shipped(client, at, shop, 12, { payment: 'cod', date: '2026-01-05' });

    await client.credit.repay({
      companyId: shop,
      amount: 500_000,
      method: 'cash',
      occurredAt: new Date(),
    });

    const owed = first.total + second.total + late.total - 500_000;

    await expect(shopper.invoices({ storeId })).resolves.toMatchObject({
      items: [
        { orderId: late.id, amount: late.total, paidAmount: 500_000, status: 'overdue' },
        { orderId: second.id, number: second.number, paidAmount: 0, status: 'open' },
        { orderId: first.id, amount: first.total, paidAmount: 0, status: 'open' },
      ],
      nextCursor: null,
    });

    const account = await shopper.account({ storeId });
    const firstDue = (await shopper.invoices({ storeId, cursor: 2 })).items[0]?.dueAt;

    expect(account).toMatchObject({
      creditLimit: 50_000_000,
      creditDays: 14,
      balance: owed,
      overdue: late.total - 500_000,
      available: 50_000_000 - owed,
      nextDueAmount: first.total + second.total,
    });
    expect(account.nextDueAt).toEqual(firstDue);
    expect(late.deliveryDate).toBe('2026-01-05');

    await client.credit.repay({
      companyId: shop,
      amount: late.total - 500_000 + first.total + 100,
      method: 'bank',
      occurredAt: new Date(),
    });

    await expect(shopper.invoices({ storeId, limit: 2 })).resolves.toMatchObject({
      items: [
        { orderId: late.id, paidAmount: late.total, status: 'paid' },
        { orderId: second.id, paidAmount: 100, status: 'open' },
      ],
      nextCursor: 2,
    });
    await expect(shopper.account({ storeId })).resolves.toMatchObject({
      balance: second.total - 100,
      overdue: 0,
      nextDueAmount: second.total - 100,
    });
    await expect(shopperAs(orgId, 'stranger').account({ storeId })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
