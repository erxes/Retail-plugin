import { describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { clientAs, sorted } from '#/test/member.ts';
import { pickAll, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

const all = (rules: unknown[]) => JSON.stringify({ match: 'all', rules });

const step = (value: string) => ({ path: 'subject.step', op: 'eq', value });

describe('one list of every order', () => {
  it('filters by where an order came from and its step, as Today counts them, and by a place', async () => {
    const client = clientAs('org-order-list');
    const at = await stockedWarehouse(client);

    const store = await client.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Танхим',
      departmentName: 'Жижиглэн',
      sourceBranchId: at.branchId,
    });

    const line = [{ productId: at.water, quantity: 1 }];
    const rep = () => client.orders.create({ kind: 'rep', branchId: at.branchId, lines: line });

    const draft = await rep();
    const accepted = await rep();
    const picking = await rep();
    const ready = await rep();

    const transfer = await client.orders.create({
      kind: 'transfer',
      branchId: at.branchId,
      toBranchId: store.branchId,
      lines: line,
    });

    await Promise.all(
      [accepted, picking, ready].map((order) => client.orders.accept({ id: order.id })),
    );

    const [started] = (await client.pickLists.list({ orderId: picking.id })).items;

    if (!started) throw new Error('a pick list');

    await client.pickLists.start({ id: started.id });
    await pickAll(client, ready.id);

    const ids = async (filter: unknown[], place?: string) =>
      sorted(
        (await client.orders.list({ filter: all(filter), at: place })).items.map((one) => one.id),
      );

    await expect(ids([{ path: 'subject.kind', op: 'eq', value: 'transfer' }])).resolves.toEqual([
      transfer.id,
    ]);
    await expect(ids([step('draft')])).resolves.toEqual(sorted([draft.id, transfer.id]));
    await expect(ids([step('accepted')])).resolves.toEqual([accepted.id]);
    await expect(ids([step('picking')])).resolves.toEqual([picking.id]);
    await expect(ids([step('ready')])).resolves.toEqual([ready.id]);
    await expect(ids([], store.branchId)).resolves.toEqual([transfer.id]);

    const board = await client.fulfilment.board({ branchId: at.branchId });

    expect(board.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(board).toMatchObject({
      draft: 2,
      accepted: 1,
      picking: 1,
      ready: 1,
      shipped: 0,
    });
  });
});
