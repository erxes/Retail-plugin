import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { answer, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

const seeReport = { permissionConfig: { cashiers: { seeReport: true } } };
const today = () => ({ from: new Date(Date.now() - 60_000), to: new Date(Date.now() + 60_000) });

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  answer.status = 200;
  await db.delete(poses);
});

afterAll(() => {
  server.close();
  sqlite.close();
});

type Api = Awaited<ReturnType<typeof till>>;

const paidSale = async (api: Api, items: { productId: string; quantity: number }[]) => {
  const order = await api.orders.save({ type: 'take', items });

  await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
  await api.orders.settle({ id: order.id });

  return order;
};

describe('daily report', () => {
  it('sums a cashier’s paid orders and their products by category', async () => {
    const api = await till(seeReport);

    await paidSale(api, [{ productId: 'p1', quantity: 2 }]);
    await paidSale(api, [
      { productId: 'p1', quantity: 1 },
      { productId: 'p2', quantity: 1 },
    ]);
    await api.orders.save({ type: 'take', items: [{ productId: 'p2', quantity: 5 }] });

    expect(await api.report.daily(today())).toEqual([
      {
        userId: 'cashier-1',
        amounts: {
          cashAmount: 2_950_000,
          mobileAmount: 0,
          totalAmount: 2_950_000,
          count: 2,
          byType: [],
        },
        categories: [
          {
            categoryId: 'cat-1',
            name: 'Drinks',
            products: [
              {
                productId: 'p1',
                name: 'Latte',
                code: 'p1',
                unitPrice: 850_000,
                count: 3,
                totalAmount: 2_550_000,
              },
              {
                productId: 'p2',
                name: 'Tea',
                code: 'p2',
                unitPrice: 400_000,
                count: 1,
                totalAmount: 400_000,
              },
            ],
          },
        ],
      },
    ]);
  });

  it('counts orders by the date asked for: created takes the unpaid one too', async () => {
    const api = await till(seeReport);

    await paidSale(api, [{ productId: 'p1', quantity: 1 }]);
    await api.orders.save({ type: 'take', items: [{ productId: 'p2', quantity: 1 }] });

    expect(await api.report.daily({ ...today(), dateType: 'created' })).toMatchObject([
      { amounts: { count: 2 } },
    ]);
    expect(await api.report.daily({ ...today(), dateType: 'due' })).toEqual([]);
  });

  it('keeps to the cashiers asked for', async () => {
    const api = await till(seeReport);

    await paidSale(api, [{ productId: 'p1', quantity: 1 }]);

    expect(await api.report.daily({ ...today(), userIds: ['someone-else'] })).toEqual([]);
  });

  it('refuses a cashier the POS doesn’t let see it', async () => {
    await expect((await till()).report.daily(today())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
