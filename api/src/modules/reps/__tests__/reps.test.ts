import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, companyIn, productIn, stockIn, storeIn } from '#/test/member.ts';

fakeCore();

const REP = [
  PERMISSIONS.productView,
  PERMISSIONS.contactView,
  PERMISSIONS.orderView,
  PERMISSIONS.orderSell,
  PERMISSIONS.visitView,
  PERMISSIONS.visitWork,
];

describe('reps', () => {
  it('keeps one rep row per member, checked against places, zones and suppliers', async () => {
    const orgId = 'org-reps';
    const manager = clientAs(orgId);

    const warehouse = await manager.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Агуулах',
      departmentName: 'Бөөний',
      gates: [{ name: 'Хаалга', keeperId: `user-${orgId}` }],
    });

    const zone = await manager.zones.create({ code: 'Z1', name: 'Төв', deliveryDays: [3, 1, 3] });
    const brand = await companyIn(manager, 'Brand LLC');

    expect(zone.deliveryDays).toEqual([1, 3]);

    const rep = await manager.reps.save({
      userId: 'rep-1',
      branchId: warehouse.branchId,
      zoneIds: [zone.id],
      supplierIds: [brand],
      monthlyTarget: 12_000_000_000,
    });

    expect(rep).toMatchObject({ userId: 'rep-1', zoneIds: [zone.id], supplierIds: [brand] });
    await expect(
      manager.reps.save({ userId: 'rep-1', branchId: warehouse.gates[0]?.id ?? '' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      manager.reps.save({ userId: 'rep-2', branchId: warehouse.branchId, zoneIds: ['nowhere'] }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      manager.reps.save({ userId: 'rep-1', branchId: warehouse.branchId, monthlyTarget: 5 }),
    ).resolves.toMatchObject({ id: rep.id, monthlyTarget: 5, zoneIds: [], supplierIds: [] });
    await expect(manager.reps.list({})).resolves.toMatchObject({ items: [{ userId: 'rep-1' }] });

    await expect(clientAs(orgId, REP, 'rep-1').me.get({})).resolves.toMatchObject({
      userId: 'rep-1',
      permissions: REP,
      rep: { userId: 'rep-1', branchId: warehouse.branchId },
      keeperOf: [],
      gates: [],
      placeIds: null,
    });
    await expect(manager.me.get({})).resolves.toMatchObject({
      rep: null,
      gates: [{ id: warehouse.gates[0]?.id, warehouseBranchId: warehouse.branchId }],
    });
    await expect(
      clientAs(orgId, REP, 'rep-1').reps.save({ userId: 'rep-1', branchId: warehouse.branchId }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(manager.reps.remove({ userId: 'rep-1' })).resolves.toEqual({ userId: 'rep-1' });
    await expect(manager.reps.remove({ userId: 'rep-1' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(clientAs('org-reps-other').reps.list({})).resolves.toEqual({ items: [] });
  });

  it('gives a rep their day: orders, visits in planned order and the month against the target', async () => {
    const orgId = 'org-rep-day';
    const manager = clientAs(orgId);

    const store = await manager.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Агуулах',
      departmentName: 'Жижиглэн',
    });

    const zone = await manager.zones.create({ code: 'Z1', name: 'Төв' });
    const first = await storeIn(manager, 'Хүслэн маркет', { zoneId: zone.id });
    const second = await storeIn(manager, 'Од мини маркет', { zoneId: zone.id });
    const cola = await productIn(manager, 'cola', 300_000);

    await stockIn(manager, store.branchId, [{ productId: cola, quantity: 50 }]);
    await manager.reps.save({
      userId: 'rep',
      branchId: store.branchId,
      zoneIds: [zone.id],
      monthlyTarget: 120_000_000,
    });
    await manager.credit.adjust({
      companyId: second,
      amount: 120_000_000,
      dueAt: new Date('2026-01-01T00:00:00Z'),
      note: 'Old debt',
    });

    const now = Date.now();

    const visit = (storeId: string, seconds: number) =>
      manager.visits.create({
        storeId,
        assignedTo: 'rep',
        plannedAt: new Date(now + seconds * 1000),
      });

    const late = await visit(second, 2);
    const early = await visit(first, 1);
    const rep = clientAs(orgId, REP, 'rep');

    await rep.visits.checkIn({ id: early.id });
    await rep.visits.complete({ id: early.id });

    const order = await rep.orders.create({
      kind: 'rep',
      branchId: store.branchId,
      companyId: first,
      lines: [{ productId: cola, quantity: 10 }],
    });

    const day = await rep.reps.today({});

    expect(day).toMatchObject({
      ordersCount: 1,
      ordersTotal: 3_000_000,
      visitsDone: 1,
      visitsTotal: 2,
      monthlyTarget: 120_000_000,
      monthSales: 3_000_000,
      stops: [
        {
          visitId: early.id,
          companyId: first,
          name: 'Хүслэн маркет',
          status: 'done',
          orderId: order.id,
          orderNumber: order.number,
          orderTotal: 3_000_000,
          overdue: 0,
        },
        {
          visitId: late.id,
          name: 'Од мини маркет',
          status: 'planned',
          orderId: null,
          overdue: 120_000_000,
        },
      ],
    });
    await expect(rep.reps.today({ date: '2026-01-01' })).resolves.toMatchObject({
      ordersCount: 0,
      stops: [],
    });
  });

  it('lists the stores of a rep’s zones with their credit; a manager sees every store', async () => {
    const orgId = 'org-rep-stores';
    const manager = clientAs(orgId);
    const north = await manager.zones.create({ code: 'N', name: 'Хойд' });
    const south = await manager.zones.create({ code: 'S', name: 'Өмнөд' });

    const store = await manager.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Агуулах',
      departmentName: 'Жижиглэн',
    });

    const near = await storeIn(manager, 'Ойрхон', {
      zoneId: north.id,
      creditLimit: 300_000_000,
      creditDays: 14,
    });

    await storeIn(manager, 'Холхон', { zoneId: south.id });
    await manager.credit.adjust({ companyId: near, amount: 100_000_000, note: 'Opening debt' });
    await manager.reps.save({ userId: 'rep', branchId: store.branchId, zoneIds: [north.id] });

    const rep = clientAs(orgId, REP, 'rep');

    await expect(rep.reps.stores({})).resolves.toMatchObject({
      items: [
        {
          companyId: near,
          name: 'Ойрхон',
          zoneId: north.id,
          status: 'active',
          creditLimit: 300_000_000,
          creditDays: 14,
          balance: 100_000_000,
          available: 200_000_000,
          lastOrderAt: null,
        },
      ],
      nextCursor: null,
    });
    await expect(manager.reps.stores({})).resolves.toMatchObject({
      items: [{ name: 'Ойрхон' }, { name: 'Холхон' }],
    });
    await expect(manager.reps.stores({ zoneId: south.id, search: 'Хол' })).resolves.toMatchObject({
      items: [{ name: 'Холхон' }],
    });
  });
});
