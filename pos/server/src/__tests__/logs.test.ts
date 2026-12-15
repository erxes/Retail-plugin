import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { answer, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

// The signed-in cashier is one of the POS's admins.
const admin = () => till({ adminIds: ['cashier-1'] });

const lattes = (quantity: number) => ({
  type: 'take' as const,
  items: [{ productId: 'p1', quantity }],
});

const line = (quantity: number) => ({
  id: 'line-1',
  productId: 'p1',
  name: 'Latte',
  quantity,
  unitPrice: 850_000,
  status: 'new' as const,
});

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

describe('change logs', () => {
  it('logs an order made, changed and cancelled, newest first', async () => {
    const api = await admin();
    const order = await api.orders.save(lattes(1));

    await api.orders.save({
      ...lattes(2),
      id: order.id,
      items: [{ productId: 'p1', quantity: 2, id: order.items[0]?.id }],
    });
    await api.orders.cancel({ id: order.id });

    const { logs, total } = await api.logs.list({ orderId: order.id });

    expect(total).toBe(3);
    expect(logs.map((log) => [log.source, log.action, log.orderNumber])).toEqual([
      ['order', 'cancel', order.number],
      ['order', 'update', order.number],
      ['order', 'create', order.number],
    ]);
    expect(logs[1]?.changes).toMatchObject([
      { field: 'totalAmount', oldValue: 850_000, newValue: 1_700_000 },
      { field: 'items', oldValue: [{ quantity: 1 }], newValue: [{ quantity: 2 }] },
    ]);
    expect(logs[0]?.changes).toContainEqual({
      field: 'totalAmount',
      oldValue: 1_700_000,
      newValue: null,
    });
  });

  it('logs a returned sale and a deleted cash-up', async () => {
    const api = await admin();
    const order = await api.orders.save(lattes(1));

    await api.orders.addPayment({ id: order.id, cashAmount: order.totalAmount });
    await api.orders.settle({ id: order.id });
    await api.orders.return({ id: order.id, cashAmount: order.totalAmount });

    const cover = await api.covers.fetchAmounts({ endAt: new Date() });

    await api.covers.remove({ id: cover.id });

    const { logs } = await api.logs.list({});
    const [deleted, returned] = logs;

    expect(deleted).toMatchObject({ source: 'cover', action: 'delete', coverId: cover.id });
    expect(returned).toMatchObject({ source: 'order', action: 'return', orderId: order.id });
    expect(returned?.changes.map((change) => change.field)).toEqual(['status', 'returnInfo']);
    expect(returned?.changes[0]?.newValue).toBe('return');
  });

  it('keeps a cart change the till sends, once, with what it took off', async () => {
    const api = await admin();

    const change = {
      id: 'event-1',
      cartId: 'cart-1',
      occurredAt: new Date('2026-11-22T10:00:00Z'),
      beforeItems: [line(3)],
      afterItems: [line(1)],
    };

    await api.logs.cart(change);
    await api.logs.cart(change);

    const { logs } = await api.logs.list({ source: 'cart' });

    expect(logs).toMatchObject([
      {
        id: 'event-1',
        cartId: 'cart-1',
        userId: 'cashier-1',
        changes: [
          { field: 'items' },
          {
            field: 'itemActions',
            newValue: [{ itemId: 'line-1', action: 'reduced', beforeCount: 3, afterCount: 1 }],
          },
        ],
      },
    ]);
  });

  it('shows the logs to admins only', async () => {
    await expect((await till()).logs.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
