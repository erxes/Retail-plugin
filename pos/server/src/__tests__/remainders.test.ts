import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { answer, startRetailApi, stock } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  answer.status = 200;
  stock.clear();
  await db.delete(poses);
});

afterAll(() => {
  server.close();
  sqlite.close();
});

const sell = (api: Awaited<ReturnType<typeof till>>, quantity: number) =>
  api.orders.save({ type: 'take', items: [{ productId: 'p1', quantity }] });

describe('remainders', () => {
  it('keeps the menu’s stock from Erkhet', async () => {
    const api = await till();

    stock.set('p1', 5).set('p2', 0);

    expect(await api.remainders.refetch()).toMatchObject({ count: 2 });
    expect(await api.remainders.list()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId: 'p1', remainder: 5 }),
        expect.objectContaining({ productId: 'p2', remainder: 0 }),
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

    expect(await api.remainders.list()).toMatchObject([{ productId: 'p1', remainder: 3 }]);
  });

  it('sells no more than the stock when the POS checks it', async () => {
    const api = await till({ checkRemainder: true });

    stock.set('p1', 1);
    await api.remainders.refetch();

    await expect(sell(api, 2)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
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
