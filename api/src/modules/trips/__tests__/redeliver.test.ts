import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, sorted, storeIn } from '#/test/member.ts';
import { acceptedOrder, depot } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

const NEXT = '2027-03-12';

describe('a shop closed on delivery', () => {
  it('goes out again on another trip: two trips, one order, one sale, goods out once', async () => {
    const orgId = 'org-redeliver';
    const manager = clientAs(orgId);
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');
    const keeper = clientAs(orgId, [PERMISSIONS.pickWork], 'keeper');
    const at = await depot(manager);
    const shop = await storeIn(manager, 'Хаалттай дэлгүүр');
    const lines = [{ productId: at.water, quantity: 24 }];
    const order = await acceptedOrder(manager, at, { companyId: shop, lines }, { date: DAY });

    const vehicle = await manager.vehicles.create({
      plate: 'УНА 55-01',
      capacityKg: 2500,
      driverId: 'driver',
      branchId: at.branchId,
    });

    const tripOn = async (date: string) => {
      const trip = await manager.trips.create({
        branchId: at.branchId,
        vehicleId: vehicle.id,
        date,
      });

      await manager.trips.addOrders({ id: trip.id, orderIds: [order.id] });

      return manager.trips.load({ id: trip.id });
    };

    const first = await tripOn(DAY);
    const [stop] = first.stops;

    await expect(balanceOf(manager, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1176,
    });

    const failed = await driver.trips.fail({
      id: first.id,
      stopId: stop?.id ?? '',
      reason: 'closed',
      note: 'Хаалгатай, утсаа авсангүй',
    });

    expect(failed).toMatchObject({
      failReason: 'closed',
      orderStatus: 'shipped',
      deliveredAt: null,
      open: true,
    });
    expect(failed.failedAt).toBeInstanceOf(Date);

    // The goods are with the driver: the trip cannot end until they are handed on or back.
    await expect(driver.trips.finish({ id: first.id })).rejects.toMatchObject({
      code: 'NOT_DELIVERED',
    });

    const attempts = await manager.orders.attempts({ id: order.id });

    expect(attempts.items).toMatchObject([
      { tripId: first.id, failReason: 'closed', backAt: null },
    ]);
    expect(attempts.suggestedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await expect(
      clientAs(orgId, [PERMISSIONS.orderAccept]).orders.reschedule({
        id: order.id,
        deliveryDate: NEXT,
        fee: 500_000,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const put = await manager.orders.reschedule({ id: order.id, deliveryDate: NEXT });

    expect(put).toMatchObject({ status: 'shipped', deliveryDate: NEXT });
    await expect(manager.credit.moves({ companyId: shop })).resolves.toMatchObject({
      data: [
        { reason: 'charge', amount: order.total, dueAt: new Date('2027-03-13T00:00:00+08:00') },
      ],
    });

    // Another vehicle takes it out again: the first trip ends, nothing is billed or taken twice.
    const second = await tripOn(NEXT);

    await expect(driver.trips.finish({ id: first.id })).resolves.toMatchObject({
      status: 'done',
      stops: [{ open: false }],
    });
    await expect(balanceOf(manager, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1176,
    });

    await driver.trips.deliver({
      id: second.id,
      stopId: second.stops[0]?.id ?? '',
      payments: [{ method: 'cash', amount: order.total }],
    });

    const { data } = await manager.credit.moves({ companyId: shop });

    expect(sorted(data.map((move) => [move.reason, move.amount]))).toEqual(
      sorted([
        ['charge', order.total],
        ['repayment', -order.total],
      ]),
    );
    await expect(manager.orders.attempts({ id: order.id })).resolves.toMatchObject({
      items: [
        { tripId: first.id, failReason: 'closed' },
        { tripId: second.id, failReason: null },
      ],
    });
    await expect(
      manager.reports.sales({ from: '2020-01-01', to: '2100-01-01' }),
    ).resolves.toMatchObject({ totals: { count: 1, total: order.total } });

    // A delivery that fails again, and is called off: a keeper takes the goods back, then the sale goes.
    const other = await acceptedOrder(manager, at, { companyId: shop, lines }, { date: NEXT });

    const third = await manager.trips.create({
      branchId: at.branchId,
      vehicleId: vehicle.id,
      date: NEXT,
    });

    await manager.trips.addOrders({ id: third.id, orderIds: [other.id] });

    const loaded = await manager.trips.load({ id: third.id });
    const out = loaded.stops[0]?.id ?? '';

    await driver.trips.fail({ id: third.id, stopId: out, reason: 'cannot_pay' });
    await expect(manager.orders.return({ id: other.id })).rejects.toMatchObject({
      code: 'NOT_BACK',
    });
    await expect(driver.trips.takeBack({ id: third.id, stopId: out })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(keeper.trips.takeBack({ id: third.id, stopId: out })).resolves.toMatchObject({
      backBy: 'keeper',
    });

    const ended = await driver.trips.finish({ id: third.id });

    // No cash taken and the goods are back: there is nothing left to settle.
    expect(ended).toMatchObject({ status: 'done', cashLeft: 0, settledBy: null });
    expect(ended.settledAt).toBeInstanceOf(Date);
    await expect(manager.orders.return({ id: other.id })).resolves.toMatchObject({
      status: 'returned',
    });
    await expect(balanceOf(manager, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1176,
    });
  });
});
