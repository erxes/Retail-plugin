import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { pushOutbox } from '#/sync/push.ts';
import { ACME, answer, config, PASSWORD, pushed, startRetailApi, TOKEN } from './retailApi.ts';
import { hub, till } from './till.ts';

const server = startRetailApi();

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  answer.status = 200;
  pushed.orders = [];
  pushed.covers = [];
  pushed.refuse.clear();
  await db.delete(poses);
});

afterAll(() => {
  server.close();
  sqlite.close();
});

describe('orders', () => {
  it('numbers the day’s orders and prices them at the POS’s prices', async () => {
    const api = await till();

    const first = await api.orders.save({
      type: 'take',
      items: [{ productId: 'p1', quantity: 2 }],
    });

    const second = await api.orders.save({
      type: 'take',
      items: [{ productId: 'p2', quantity: 1 }],
    });

    expect(first.number).toMatch(/^\d{8}_0001$/);
    expect(second.number).toMatch(/^\d{8}_0002$/);
    expect(first.totalAmount).toBe(1_700_000);
    expect(first.items).toMatchObject([{ name: 'p1 - Latte', quantity: 2, unitPrice: 850_000 }]);
    // An order is open until it is paid.
    expect(first.status).toBe('new');
  });

  it('lists orders sorted as asked, and by due date', async () => {
    const api = await till();
    const tomorrow = new Date(Date.now() + 86_400_000);
    const now = await api.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    const later = await api.orders.save({
      type: 'save',
      items: [{ productId: 'p2', quantity: 1 }],
      dueAt: tomorrow,
    });

    const ids = async (filter: Parameters<typeof api.orders.list>[0]) =>
      (await api.orders.list(filter)).orders.map((order) => order.id);

    expect(later.status).toBe('pending');
    expect(await ids({ sortField: 'createdAt', sortDirection: 'asc' })).toEqual([now.id, later.id]);
    expect(await ids({ sortField: 'createdAt', sortDirection: 'desc' })).toEqual([
      later.id,
      now.id,
    ]);
    expect(await ids({ dueFrom: new Date(), dueTo: new Date(tomorrow.getTime() + 1) })).toEqual([
      later.id,
    ]);
  });

  it('refuses a product the POS doesn’t sell, and fractions it bans', async () => {
    const api = await till({ banFractions: true });

    await expect(
      api.orders.save({ items: [{ productId: 'nope', quantity: 1 }] }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      api.orders.save({ items: [{ productId: 'p1', quantity: 1.5 }] }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('prices a product at the lowest open price list tier its quantity reaches', async () => {
    const base = config();
    const [latte, tea] = base.products;
    const past = new Date(Date.now() - 86_400_000).toISOString();

    answer.body = {
      ...base,
      products: [
        {
          ...latte,
          tiers: [
            { minQuantity: 3, price: 800_000, startsAt: null, endsAt: null },
            { minQuantity: 6, price: 700_000, startsAt: null, endsAt: past },
          ],
        },
        tea,
      ],
    };
    await hub().configs.fetch({ token: TOKEN });

    const { token } = await hub().auth.login({
      posId: 'pos-1',
      email: 'cashier@shop.test',
      password: PASSWORD,
    });

    const one = await hub(token).orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    const split = await hub(token).orders.save({
      items: [
        { productId: 'p1', quantity: 2 },
        { productId: 'p1', quantity: 4 },
      ],
    });

    expect(one.totalAmount).toBe(850_000);
    expect(split.items.map((item) => item.unitPrice)).toEqual([800_000, 800_000]);
    expect(split.totalAmount).toBe(4_800_000);
  });
});

describe('payments', () => {
  it('takes payments up to the total, settles, and pushes the paid order once online', async () => {
    const api = await till();
    const order = await api.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

    await api.orders.addPayment({ id: order.id, cashAmount: 500_000 });
    await expect(
      api.orders.addPayment({ id: order.id, cashAmount: 500_000 }),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(api.orders.settle({ id: order.id })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    await api.orders.addPayment({ id: order.id, paidAmounts: [{ type: 'card', amount: 350_000 }] });

    const paid = await api.orders.settle({
      id: order.id,
      billType: 'company',
      registerNumber: '1234567',
    });

    expect(paid.paidAt).toBeInstanceOf(Date);
    expect(paid.syncState).toBe('pending');

    await pushOutbox();

    expect(pushed.orders).toMatchObject([{ id: order.id, cashAmount: 500_000 }]);
    expect((await api.orders.detail({ id: order.id })).syncState).toBe('synced');
    expect(await api.sync.status()).toMatchObject({ pending: 0, synced: 1, refused: [] });
  });

  it('keeps an order sales refused, with why, and sends it again on demand', async () => {
    const api = await till();
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.addPayment({ id: order.id, cashAmount: 400_000 });
    await api.orders.settle({ id: order.id });
    pushed.refuse.add(order.id);
    await pushOutbox();

    expect((await api.sync.status()).refused).toEqual([
      { id: order.id, number: order.number, error: 'Refused by the fake' },
    ]);

    pushed.refuse.clear();
    await api.sync.now();

    expect((await api.orders.detail({ id: order.id })).syncState).toBe('synced');
  });

  it('returns a paid order only for what was paid, and only for an admin', async () => {
    const cashier = await till();
    const order = await cashier.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await cashier.orders.addPayment({ id: order.id, cashAmount: 400_000 });
    await cashier.orders.settle({ id: order.id });

    await expect(
      cashier.orders.return({ id: order.id, cashAmount: 400_000 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const api = await till({ adminIds: ['cashier-1'] });

    await expect(api.orders.return({ id: order.id, cashAmount: 100 })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    const returned = await api.orders.return({ id: order.id, cashAmount: 400_000 });

    expect(returned).toMatchObject({ status: 'return', syncState: 'pending' });
  });

  it('cancels only an unpaid order', async () => {
    const api = await till();
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.cancel({ id: order.id });

    await expect(api.orders.detail({ id: order.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('asks for the POS’s order password before deleting an order', async () => {
    const api = await till({ orderPassword: '1234' });
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await expect(api.orders.cancel({ id: order.id, password: '0000' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(api.orders.cancel({ id: order.id, password: '1234' })).resolves.toEqual({
      id: order.id,
    });
  });
});

describe('buyers', () => {
  it('finds a buyer through the retail API and keeps it on the order and its push', async () => {
    const api = await till();
    const [bold] = await api.buyers.search({ kind: 'customer', search: 'Bold' });

    expect(bold).toMatchObject({ id: 'cust-1', name: 'Bold' });

    const order = await api.orders.save({
      items: [{ productId: 'p2', quantity: 1 }],
      buyerType: 'customer',
      buyerId: bold?.id,
      buyerName: bold?.name,
    });

    expect(order).toMatchObject({ buyerType: 'customer', buyerId: 'cust-1', buyerName: 'Bold' });

    await api.orders.addPayment({ id: order.id, cashAmount: 400_000 });
    await api.orders.settle({ id: order.id });
    await pushOutbox();

    expect(pushed.orders).toMatchObject([{ buyerType: 'customer', buyerId: 'cust-1' }]);
  });

  it('finds the company a receipt is made out to, or says the number is unknown', async () => {
    const api = await till();

    await expect(api.buyers.findCompany({ no: ACME.regNo })).resolves.toEqual({
      tin: ACME.tin,
      name: ACME.name,
    });
    await expect(api.buyers.findCompany({ no: '7654321' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'No company with registration number 7654321',
    });
  });

  it('asks for a phone or an email before adding a customer', async () => {
    const api = await till();

    await expect(api.buyers.create({ firstName: 'Tuya' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });
});
