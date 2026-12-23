import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, productIn, sorted, stockIn, storeIn } from '#/test/member.ts';
import { pickAll } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

const tugrik = (amount: number) => amount * 100;

const KHAN = { type: 'khanbank', title: 'ХасБанк шилжүүлэг' };

/** A warehouse taking transfers to Khan Bank, a shop with credit whose owner has points. */
const setUp = async (orgId: string, creditLimit = tugrik(1_000_000)) => {
  const manager = clientAs(orgId);

  const warehouse = await manager.places.open({
    kind: 'warehouse',
    aimag: 'khovsgol',
    name: 'Мөрөн агуулах',
    departmentName: 'Бөөний',
  });

  await manager.places.update({ branchId: warehouse.branchId, paymentTypes: [KHAN] });

  const beer = await productIn(manager, 'beer', tugrik(40_000));

  await stockIn(manager, warehouse.branchId, [{ productId: beer, quantity: 100 }]);

  const shop = await storeIn(manager, 'Хүслэн маркет', { creditLimit, creditDays: 30 });
  const owner = await manager.customers.create({ firstName: 'Болд' });

  await manager.settings.set({ pointValue: tugrik(1) });
  await manager.points.adjust({ customerId: owner.id, points: 100_000, note: 'Урамшуулал' });

  const vehicle = await manager.vehicles.create({
    plate: 'УНА 77-01',
    capacityKg: 1000,
    driverId: 'driver',
    branchId: warehouse.branchId,
  });

  /** A shipped 800,000 ₮ order of 20 beers on the day's trip. */
  const onTrip = async () => {
    const order = await manager.orders.create({
      kind: 'rep',
      branchId: warehouse.branchId,
      companyId: shop,
      customerId: owner.id,
      deliveryDate: DAY,
      lines: [{ productId: beer, quantity: 20 }],
    });

    await manager.orders.accept({ id: order.id });
    await pickAll(manager, order.id);

    const trip = await manager.trips.create({
      branchId: warehouse.branchId,
      vehicleId: vehicle.id,
      date: DAY,
    });

    await manager.trips.addOrders({ id: trip.id, orderIds: [order.id] });

    const loaded = await manager.trips.load({ id: trip.id });

    return { order, trip: loaded, stopId: loaded.stops[0]?.id ?? '' };
  };

  return { manager, warehouse, shop, owner, onTrip };
};

describe('paying on delivery as at a till', () => {
  it('splits 800,000 ₮ into points, a transfer, cash and credit, each counted once', async () => {
    const orgId = 'org-mixed';
    const { manager, shop, owner, onTrip } = await setUp(orgId);
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');
    const { order, trip, stopId } = await onTrip();

    expect(order.total).toBe(tugrik(800_000));

    const stop = await driver.trips.deliver({
      id: trip.id,
      stopId,
      payments: [
        { method: 'points', amount: tugrik(100_000) },
        { method: 'transfer', type: 'khanbank', amount: tugrik(200_000) },
        { method: 'cash', amount: tugrik(400_000) },
        { method: 'credit', amount: tugrik(100_000) },
      ],
    });

    expect(stop).toMatchObject({ orderStatus: 'delivered', collected: tugrik(400_000) });

    // Points came off once: the order is 700,000 now, and the shop owes it less what came in.
    await expect(manager.orders.get({ id: order.id })).resolves.toMatchObject({
      total: tugrik(700_000),
      pointsSpent: 100_000,
      pointsDiscount: tugrik(100_000),
      cashAmount: tugrik(400_000),
      mobileAmount: tugrik(200_000),
    });
    await expect(manager.points.balance({ customerId: owner.id })).resolves.toMatchObject({
      balance: 0,
    });

    const { items } = await manager.payments.list({ orderId: order.id });

    expect(sorted(items.map((one) => [one.method, one.amount, one.status, one.title]))).toEqual(
      sorted([
        ['cash', tugrik(400_000), 'confirmed', ''],
        ['credit', tugrik(100_000), 'confirmed', ''],
        ['points', tugrik(100_000), 'confirmed', ''],
        ['transfer', tugrik(200_000), 'pending', KHAN.title],
      ]),
    );

    // The transfer is still being matched: the shop owes 300,000 until the bank shows it.
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(300_000),
    });
    await expect(manager.trips.settlement({ id: trip.id })).resolves.toMatchObject({
      expected: tugrik(400_000),
      pendingTransfers: tugrik(200_000),
    });

    const transfer = items.find((one) => one.method === 'transfer');

    await expect(
      manager.payments.confirm({ id: transfer?.id ?? '', reference: 'KHAN-0001' }),
    ).resolves.toMatchObject({ status: 'confirmed', reference: 'KHAN-0001' });
    // The bank's notice sent again pays nothing more.
    await expect(
      manager.payments.confirm({ id: transfer?.id ?? '', reference: 'KHAN-0001' }),
    ).resolves.toMatchObject({ status: 'confirmed' });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(100_000),
    });

    // 100,000 points + 600,000 paid + 100,000 on credit; the driver hands over 400,000.
    const moves = (await manager.credit.moves({ companyId: shop })).data;

    expect(sorted(moves.map((move) => [move.reason, move.amount, move.method]))).toEqual(
      sorted([
        ['charge', tugrik(700_000), null],
        ['repayment', -tugrik(400_000), 'cash'],
        ['repayment', -tugrik(200_000), 'bank'],
      ]),
    );
    expect(moves.find((move) => move.reason === 'charge')?.dueAt?.getTime()).toBeGreaterThan(
      Date.now() + 29 * 86_400_000,
    );
    await expect(
      manager.reports.sales({ from: '2020-01-01', to: '2100-01-01' }),
    ).resolves.toMatchObject({
      totals: {
        total: tugrik(700_000),
        cashAmount: tugrik(400_000),
        mobileAmount: tugrik(200_000),
        creditAmount: tugrik(100_000),
      },
    });
    await driver.trips.finish({ id: trip.id });
    await expect(
      manager.trips.handover({ id: trip.id, amount: tugrik(400_000) }),
    ).resolves.toMatchObject({ difference: 0 });
  });

  it('refuses what does not add up: short cash, too few points, credit past the limit, a bank transaction twice', async () => {
    const orgId = 'org-mixed-refused';
    const { manager, owner, onTrip } = await setUp(orgId, tugrik(50_000));
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');
    const { order, trip, stopId } = await onTrip();

    const deliver = (payments: Parameters<typeof driver.trips.deliver>[0]['payments']) =>
      driver.trips.deliver({ id: trip.id, stopId, payments });

    // Cash on delivery is whole: nothing moves to credit by itself, a driver cannot hand it short.
    await expect(deliver([{ method: 'cash', amount: tugrik(700_000) }])).rejects.toMatchObject({
      code: 'PAYMENT_REFUSED',
    });
    await expect(
      deliver([
        { method: 'points', amount: tugrik(200_000) },
        { method: 'cash', amount: tugrik(600_000) },
      ]),
    ).rejects.toMatchObject({ code: 'POINTS_REFUSED' });
    await expect(
      deliver([
        { method: 'cash', amount: tugrik(700_000) },
        { method: 'credit', amount: tugrik(100_000) },
      ]),
    ).rejects.toMatchObject({ code: 'PAYMENT_REFUSED' });
    await expect(
      deliver([{ method: 'transfer', type: 'golomt', amount: tugrik(800_000) }]),
    ).rejects.toMatchObject({ code: 'PAYMENT_REFUSED' });
    await expect(manager.points.balance({ customerId: owner.id })).resolves.toMatchObject({
      balance: 100_000,
    });

    await deliver([
      { method: 'transfer', type: 'khanbank', amount: tugrik(800_000), reference: 'KHAN-9' },
    ]);
    await expect(manager.orders.get({ id: order.id })).resolves.toMatchObject({
      status: 'delivered',
    });

    const next = await onTrip();

    await expect(
      driver.trips.deliver({
        id: next.trip.id,
        stopId: next.stopId,
        payments: [
          { method: 'transfer', type: 'khanbank', amount: tugrik(800_000), reference: 'KHAN-9' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'PAYMENT_REFUSED' });
  });

  it('takes a transfer once: while it waits to be matched it is not entered as a repayment too', async () => {
    const orgId = 'org-mixed-waiting';
    const { manager, warehouse, shop, onTrip } = await setUp(orgId);
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');

    const deliver = async (transfer: number) => {
      const { order, trip, stopId } = await onTrip();

      await driver.trips.deliver({
        id: trip.id,
        stopId,
        payments: [
          { method: 'transfer', type: 'khanbank', amount: transfer },
          { method: 'credit', amount: order.total - transfer },
        ],
      });

      const { items } = await manager.payments.list({ orderId: order.id, status: 'pending' });

      return { order, paymentId: items[0]?.id ?? '' };
    };

    const { order, paymentId } = await deliver(tugrik(500_000));

    // The card names the money on its way; the day's board asks for it to be matched.
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(800_000),
      waiting: tugrik(500_000),
    });

    const listed = (await manager.payments.list({ companyId: shop })).items;

    expect(listed.find((one) => one.id === paymentId)).toMatchObject({
      orderNumber: order.number,
      status: 'pending',
    });
    expect(
      (await manager.fulfilment.board({ branchId: warehouse.branchId })).alerts,
    ).toContainEqual(
      expect.objectContaining({
        kind: 'transfer_waiting',
        orderId: order.id,
        title: 'Хүслэн маркет',
        detail: '₮500,000',
      }),
    );

    // The same money again is refused; what is owed beyond it is taken.
    await expect(
      manager.credit.repay({ companyId: shop, amount: tugrik(500_000), method: 'bank' }),
    ).rejects.toMatchObject({ code: 'TRANSFER_WAITING', data: { waiting: tugrik(500_000) } });
    await manager.credit.repay({ companyId: shop, amount: tugrik(300_000), method: 'cash' });
    await manager.payments.confirm({ id: paymentId, reference: 'KHAN-77' });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: 0,
      waiting: 0,
    });

    // What was paid on delivery goes with its order, not off the credit's own list.
    const paid = (await manager.credit.moves({ companyId: shop })).data.find(
      (move) => move.paymentId === paymentId,
    );

    await expect(manager.credit.removeMove({ id: paid?.id ?? '' })).rejects.toMatchObject({
      code: 'CREDIT_REFUSED',
    });

    // One that never came in is turned down: the shop owes it still, and pays it another way.
    const missing = await deliver(tugrik(100_000));

    await expect(manager.payments.reject({ id: missing.paymentId })).resolves.toMatchObject({
      status: 'rejected',
    });
    await expect(manager.payments.reject({ id: missing.paymentId })).rejects.toMatchObject({
      code: 'NOT_PENDING',
    });
    await expect(manager.orders.get({ id: missing.order.id })).resolves.toMatchObject({
      mobileAmount: 0,
    });
    await manager.credit.repay({ companyId: shop, amount: tugrik(800_000), method: 'bank' });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({ balance: 0 });
    await expect(driver.payments.reject({ id: missing.paymentId })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
