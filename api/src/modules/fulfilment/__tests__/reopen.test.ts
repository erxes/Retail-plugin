import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs } from '#/test/member.ts';
import { pickAll, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

describe('a finished pick list', () => {
  it('opens again while the order is in the warehouse, and the order gets back what was cut', async () => {
    const orgId = 'org-reopen';
    const manager = clientAs(orgId);
    const at = await stockedWarehouse(manager);
    const keeper = clientAs(orgId, [PERMISSIONS.pickWork], 'keeper');

    const order = await manager.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      lines: [{ productId: at.juice, quantity: 10 }],
    });

    await manager.orders.accept({ id: order.id });

    const [list] = (await keeper.pickLists.list({})).items;
    const id = list?.id ?? '';
    const lineId = (await keeper.pickLists.get({ id })).lines[0]?.id ?? '';

    // A slip of the finger: 1 instead of 10, and the list is finished.
    await expect(keeper.pickLists.reopen({ id })).rejects.toMatchObject({ code: 'NOT_DONE' });
    await keeper.pickLists.pick({ id, lineId, pickedQuantity: 1 });
    await keeper.pickLists.finish({ id, packages: 1 });
    await expect(manager.orders.list({ ready: true })).resolves.toMatchObject({
      items: [{ id: order.id, total: 1_380_000 }],
    });

    await expect(
      clientAs(orgId, [PERMISSIONS.pickWork], 'other-keeper').pickLists.reopen({ id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(keeper.pickLists.reopen({ id })).resolves.toMatchObject({
      status: 'picking',
      doneAt: null,
      orderStatus: 'accepted',
      lines: [{ quantity: 10, pickedQuantity: 1 }],
    });
    await expect(manager.orders.list({ ready: true })).resolves.toMatchObject({ items: [] });

    await keeper.pickLists.pick({ id, lineId, pickedQuantity: 9 });
    await keeper.pickLists.finish({ id, packages: 2 });
    await expect(manager.orders.get({ id: order.id })).resolves.toMatchObject({
      total: 9 * 1_380_000,
      lines: [{ quantity: 9, requestedQuantity: 10, amount: 9 * 1_380_000 }],
    });
    await expect(manager.orders.list({ ready: true })).resolves.toMatchObject({
      items: [{ id: order.id }],
    });
    await expect(balanceOf(manager, at.juice, at.branchId)).resolves.toMatchObject({
      quantity: 10,
      reserved: 9,
    });

    // Gone out of the door, it stays as it was picked.
    await manager.orders.ship({ id: order.id });
    await expect(keeper.pickLists.reopen({ id })).rejects.toMatchObject({ code: 'LEFT' });
  });

  it('brings a line cut to nothing back in full', async () => {
    const manager = clientAs('org-reopen-full');
    const at = await stockedWarehouse(manager);

    const order = await manager.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      lines: [
        { productId: at.milk, quantity: 4 },
        { productId: at.water, quantity: 2 },
      ],
    });

    await manager.orders.accept({ id: order.id });
    await pickAll(manager, order.id, { [at.milk]: 0 });
    await expect(manager.orders.get({ id: order.id })).resolves.toMatchObject({
      total: 2 * 780_000,
    });

    const cold = (await manager.pickLists.list({ orderId: order.id })).items.find(
      (list) => list.gateId === at.cold,
    );

    const id = cold?.id ?? '';

    await manager.pickLists.reopen({ id });

    const lineId = (await manager.pickLists.get({ id })).lines[0]?.id ?? '';

    await manager.pickLists.pick({ id, lineId, pickedQuantity: 4 });
    await manager.pickLists.finish({ id, packages: 1 });
    await expect(manager.orders.list({ ready: true })).resolves.toMatchObject({
      items: [{ id: order.id, total: order.total }],
    });
  });
});
