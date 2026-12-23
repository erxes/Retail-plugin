import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, productIn, stockIn } from '#/test/member.ts';
import { pickAll, stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

describe('transfers', () => {
  it('leave the warehouse when shipped, ride as coming, and come in once the store receives them', async () => {
    const orgId = 'org-transfer';
    const manager = clientAs(orgId);
    const at = await stockedWarehouse(manager);

    const store = await manager.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Танхим',
      departmentName: 'Жижиглэн',
      sourceBranchId: at.branchId,
    });

    const hall = clientAs(orgId, [PERMISSIONS.stockView, PERMISSIONS.stockManage], 'hall');
    const ask = { kind: 'transfer' as const, branchId: at.branchId, toBranchId: store.branchId };
    const lines = [{ productId: at.water, quantity: 4 }];

    await expect(
      clientAs(orgId, [PERMISSIONS.orderSell]).orders.create({ ...ask, lines }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      hall.orders.create({ ...ask, toBranchId: at.branchId, lines }),
    ).rejects.toMatchObject({ status: 400 });

    const asked = await hall.orders.create({ ...ask, lines });

    expect(asked).toMatchObject({
      kind: 'transfer',
      number: 'ШЗ-000001',
      toBranchId: store.branchId,
      total: 0,
      payment: null,
    });
    expect(asked.deliveryDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(
      hall.orders.create({ ...ask, lines: [{ productId: at.water, quantity: 1, unitPrice: 5 }] }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await manager.orders.accept({ id: asked.id });
    await pickAll(manager, asked.id);

    const shipped = await manager.orders.ship({ id: asked.id });

    expect(shipped).toMatchObject({ status: 'shipped', paidAt: null, creditAmount: 0 });
    await expect(balanceOf(manager, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 2,
    });
    // On the road: the store sees it coming and sells none of it yet.
    await expect(balanceOf(manager, at.water, store.branchId)).resolves.toMatchObject({
      quantity: 0,
      free: 0,
      coming: 4,
    });
    await expect(
      manager.orders.deliver({ id: asked.id, payments: [{ method: 'cash', amount: 1 }] }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(manager.orders.receive({ id: 'nope' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    await expect(hall.orders.receive({ id: asked.id })).resolves.toMatchObject({
      status: 'delivered',
      deliveredBy: 'hall',
      lines: [{ quantity: 4, receivedQuantity: 4 }],
    });
    await expect(balanceOf(manager, at.water, store.branchId)).resolves.toMatchObject({
      quantity: 4,
      coming: 0,
    });
    await expect(hall.orders.receive({ id: asked.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });

    // One of two is lost on the road: the store gets one, the warehouse does not get it back.
    const short = await hall.orders.create({
      ...ask,
      lines: [{ productId: at.water, quantity: 2 }],
    });

    await manager.orders.accept({ id: short.id });
    await pickAll(manager, short.id);
    await manager.orders.ship({ id: short.id });
    await hall.orders.receive({
      id: short.id,
      lines: [{ lineId: short.lines[0]?.id ?? '', quantity: 1 }],
    });
    await expect(balanceOf(manager, at.water, store.branchId)).resolves.toMatchObject({
      quantity: 5,
    });
    await expect(balanceOf(manager, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 0,
    });
    await expect(manager.receipts.list({ referenceId: asked.id })).resolves.toMatchObject({
      data: [],
    });
    await expect(manager.orders.return({ id: asked.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
  });

  it('come into another warehouse, in the lots they left in', async () => {
    const manager = clientAs('org-transfer-in');
    const from = await stockedWarehouse(manager);

    const to = await manager.places.open({
      kind: 'warehouse',
      aimag: 'ovorkhangai',
      name: 'Хархорин',
      departmentName: 'Хархорин бөөний',
      gates: [{ name: 'Ундаа' }],
    });

    const [gate = ''] = to.gates.map((one) => one.id);

    await manager.productPlaces.set({
      warehouseBranchId: to.branchId,
      gateId: gate,
      productIds: [from.milk],
    });

    const asked = await manager.orders.create({
      kind: 'transfer',
      branchId: from.branchId,
      toBranchId: to.branchId,
      lines: [{ productId: from.milk, quantity: 5 }],
    });

    await manager.orders.accept({ id: asked.id });
    await pickAll(manager, asked.id);
    await manager.orders.ship({ id: asked.id });
    await manager.orders.receive({ id: asked.id });

    await expect(balanceOf(manager, from.milk, to.branchId)).resolves.toMatchObject({
      quantity: 5,
    });
    await expect(balanceOf(manager, from.milk, from.branchId)).resolves.toMatchObject({
      quantity: 15,
    });
  });
});

describe('cancelling', () => {
  it('lets the creator cancel their draft and a manager an accepted order; what it held is free', async () => {
    const orgId = 'org-cancel';
    const manager = clientAs(orgId);
    const at = await stockedWarehouse(manager);
    const rep = clientAs(orgId, [PERMISSIONS.orderView, PERMISSIONS.orderSell], 'rep');
    const other = clientAs(orgId, [PERMISSIONS.orderView, PERMISSIONS.orderSell], 'other-rep');
    const lines = [{ productId: at.water, quantity: 2 }];
    const draft = await rep.orders.create({ kind: 'rep', branchId: at.branchId, lines });

    await expect(other.orders.cancel({ id: draft.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const cancelled = await rep.orders.cancel({ id: draft.id });

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.closedAt).toBeInstanceOf(Date);

    const accepted = await rep.orders.create({ kind: 'rep', branchId: at.branchId, lines });

    await manager.orders.accept({ id: accepted.id });
    await expect(rep.orders.cancel({ id: accepted.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await manager.orders.cancel({ id: accepted.id });

    await expect(manager.pickLists.list({ orderId: accepted.id })).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    await expect(manager.stock.reservations({})).resolves.toMatchObject({ items: [] });
    await expect(manager.orders.cancel({ id: accepted.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
  });
});

describe('the till', () => {
  it('rings a sale up and delivers it in one step, paid at the till', async () => {
    const client = clientAs('org-till');

    const store = await client.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Дэлгүүр',
      departmentName: 'Жижиглэн',
    });

    const cola = await productIn(client, 'cola', 300_000);

    await stockIn(client, store.branchId, [{ productId: cola, quantity: 10, unitCost: 200_000 }]);

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: store.branchId,
      lines: [{ productId: cola, quantity: 3 }],
      payment: { cashAmount: 500_000, cardAmount: 400_000 },
    });

    expect(sale).toMatchObject({
      kind: 'pos',
      status: 'delivered',
      payment: null,
      cashAmount: 500_000,
      cardAmount: 400_000,
    });
    expect(sale.paidAt).toBeInstanceOf(Date);
    expect(sale.shippedAt).toEqual(sale.paidAt);
    expect(sale.deliveredAt).toEqual(sale.paidAt);
    await expect(balanceOf(client, cola, store.branchId)).resolves.toMatchObject({ quantity: 7 });
    await expect(
      client.reports.sales({ from: '2020-01-01', to: '2100-01-01' }),
    ).resolves.toMatchObject({
      totals: { count: 1, total: 900_000, cardAmount: 400_000 },
    });
    await expect(
      client.orders.checkout({
        kind: 'pos',
        branchId: store.branchId,
        lines: [{ productId: cola, quantity: 1 }],
        payment: { cashAmount: 1 },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
