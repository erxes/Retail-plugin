import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, storeIn } from '#/test/member.ts';
import { pickAll, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

describe('the warehouse board', () => {
  it('counts orders per step, pick lists per gate, and what needs a look', async () => {
    const orgId = 'org-board';
    const client = clientAs(orgId);
    const at = await stockedWarehouse(client);
    const shop = await storeIn(client, 'Од мини маркет');

    const order = (productId: string, quantity: number, companyId: string | null = null) =>
      client.orders.create({
        kind: 'rep',
        branchId: at.branchId,
        companyId,
        lines: [{ productId, quantity }],
      });

    const short = await order(at.water, 5, shop);
    const shorter = await order(at.water, 3);
    const accepted = await order(at.milk, 4);
    const ready = await order(at.juice, 2);
    const shipped = await order(at.juice, 1);
    const delivered = await order(at.milk, 1);

    for (const one of [accepted, ready, shipped, delivered])
      await client.orders.accept({ id: one.id });

    for (const one of [ready, shipped, delivered]) await pickAll(client, one.id);

    await client.orders.ship({ id: shipped.id });
    await client.orders.ship({ id: delivered.id });
    await client.orders.deliver({
      id: delivered.id,
      payments: [{ method: 'cash', amount: delivered.total }],
    });
    await client.credit.adjust({
      companyId: shop,
      amount: 120_000_000,
      dueAt: new Date('2026-01-01T00:00:00Z'),
      note: 'Old debt',
    });

    const board = await client.fulfilment.board({ branchId: at.branchId });

    expect(board).toMatchObject({
      draft: 2,
      accepted: 1,
      ready: 1,
      shipped: 1,
      delivered: 1,
      trips: [],
    });
    expect(board.gates).toEqual([
      { gateId: at.drinks, name: 'Ундаа', keeperId: 'keeper', total: 1, done: 1, linesLeft: 0 },
      { gateId: at.cold, name: 'Хөргүүр', keeperId: null, total: 1, done: 0, linesLeft: 1 },
    ]);
    expect(board.alerts.toSorted((a, b) => a.title.localeCompare(b.title))).toEqual(
      [
        {
          kind: 'shortage',
          orderId: short.id,
          tripId: null,
          companyId: shop,
          title: 'Од мини маркет',
          detail: 'water',
        },
        {
          kind: 'shortage',
          orderId: shorter.id,
          tripId: null,
          companyId: null,
          title: shorter.number,
          detail: 'water',
        },
        {
          kind: 'overdue',
          orderId: null,
          tripId: null,
          companyId: shop,
          title: 'Од мини маркет',
          detail: '₮1,200,000',
        },
      ].toSorted((a, b) => a.title.localeCompare(b.title)),
    );
    await expect(
      client.fulfilment.board({ branchId: at.branchId, date: '2026-01-01' }),
    ).resolves.toMatchObject({ delivered: 0, draft: 2 });
    await expect(
      clientAs(orgId, [PERMISSIONS.pickWork], 'keeper').fulfilment.board({ branchId: at.branchId }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
