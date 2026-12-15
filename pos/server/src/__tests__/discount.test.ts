import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { answer, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

const lets = (limit: number) => ({
  permissionConfig: { cashiers: { directDiscount: true, directDiscountLimit: limit } },
});

// Two lattes: 1,700,000 before the discount.
const lattes = { type: 'take' as const, items: [{ productId: 'p1', quantity: 2 }] };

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

describe('direct discount', () => {
  it('takes a percent off every sold line and keeps it on the order', async () => {
    const api = await till(lets(20));
    const order = await api.orders.save({ ...lattes, directDiscount: 10 });

    expect(order.totalAmount).toBe(1_530_000);
    expect(order.items).toMatchObject([{ discountPercent: 10, discount: 170_000 }]);
    expect(order).toMatchObject({ directDiscount: 10, directIsAmount: false });
  });

  it('turns an amount into its percent of the order', async () => {
    const api = await till(lets(20));

    const order = await api.orders.save({
      ...lattes,
      directDiscount: 340_000,
      directIsAmount: true,
    });

    expect(order.totalAmount).toBe(1_360_000);
    expect(order.items).toMatchObject([{ discountPercent: 20, discount: 340_000 }]);
  });

  it('refuses more than the role’s limit, and a role the POS gives none', async () => {
    await expect(
      (await till(lets(5))).orders.save({ ...lattes, directDiscount: 10 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      (await till()).orders.save({ ...lattes, directDiscount: 10 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('leaves an order without one at its full price', async () => {
    const order = await (await till()).orders.save(lattes);

    expect(order.totalAmount).toBe(1_700_000);
    expect(order.items).toMatchObject([{ discount: 0 }]);
  });
});
