import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, productIn, stockIn, storeIn } from '#/test/member.ts';

fakeCore();

const DAY = '2027-03-10';

/** ₮ in minor units. */
const tugrik = (amount: number) => amount * 100;

describe('a day at Mörön', () => {
  it('balances goods and money at day end: 92 + 8 = 100 units, 15,000 + 3,000 = 18,000 ₮', async () => {
    const orgId = 'org-moron-day';
    const manager = clientAs(orgId);
    const driver = clientAs(orgId, [PERMISSIONS.tripDrive], 'driver');
    const keeper = clientAs(orgId, [PERMISSIONS.pickWork], 'keeper');

    const cashier = clientAs(
      orgId,
      [PERMISSIONS.creditView, PERMISSIONS.creditManage, PERMISSIONS.tripManage],
      'cashier',
    );

    const warehouse = await manager.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Мөрөн агуулах',
      departmentName: 'Бөөний борлуулалт',
      keeperId: 'keeper',
      gates: [
        { name: 'Ундаа', keeperId: 'water-keeper' },
        { name: 'Хөргүүр', keeperId: 'cold-keeper' },
      ],
    });

    const [drinks = '', cold = ''] = warehouse.gates.map((gate) => gate.id);
    const water = await productIn(manager, 'water', tugrik(2000));
    const milk = await productIn(manager, 'milk', tugrik(3000));
    const branchId = warehouse.branchId;

    await manager.productPlaces.set({
      warehouseBranchId: branchId,
      gateId: drinks,
      productIds: [water],
    });
    await manager.productPlaces.set({
      warehouseBranchId: branchId,
      gateId: cold,
      productIds: [milk],
    });
    await stockIn(manager, branchId, [
      { productId: water, quantity: 60 },
      { productId: milk, quantity: 40 },
    ]);

    const shop = await storeIn(manager, 'Сэлэнгэ хүнс', {
      creditLimit: tugrik(100_000),
      creditDays: 14,
    });

    const porter = await manager.vehicles.create({
      plate: '02-12 ХӨА',
      capacityKg: 1500,
      driverId: 'driver',
      branchId,
    });

    const units = async () => {
      const [w, m] = await Promise.all(
        [water, milk].map(
          async (productId) =>
            (await manager.stock.balances({ branchId, productIds: productId })).items[0],
        ),
      );

      return {
        warehouse: (w?.quantity ?? 0) + (m?.quantity ?? 0),
        free: (w?.free ?? 0) + (m?.free ?? 0),
        coming: (w?.coming ?? 0) + (m?.coming ?? 0),
      };
    };

    const ordered = await manager.orders.create({
      kind: 'rep',
      branchId,
      companyId: shop,
      deliveryDate: DAY,
      lines: [
        { productId: water, quantity: 6 },
        { productId: milk, quantity: 4 },
      ],
    });

    expect(ordered.total).toBe(tugrik(24_000));
    await expect(units()).resolves.toEqual({ warehouse: 100, free: 90, coming: 0 });

    await manager.orders.accept({ id: ordered.id });

    // Two keepers pick at their gates: the cold gate finds 3 milk of 4.
    const lists = (await manager.pickLists.list({ orderId: ordered.id })).items;

    for (const [keeperId, gateId, picked] of [
      ['water-keeper', drinks, 6],
      ['cold-keeper', cold, 3],
    ] as const) {
      const gateKeeper = clientAs(orgId, [PERMISSIONS.pickWork], keeperId);
      const list = lists.find((one) => one.gateId === gateId);
      const { lines } = await gateKeeper.pickLists.get({ id: list?.id ?? '' });

      await gateKeeper.pickLists.pick({
        id: list?.id ?? '',
        lineId: lines[0]?.id ?? '',
        pickedQuantity: picked,
      });
      await gateKeeper.pickLists.finish({ id: list?.id ?? '', packages: 1 });
    }

    const picked = await manager.orders.get({ id: ordered.id });

    expect(picked.total).toBe(tugrik(21_000));
    await expect(units()).resolves.toEqual({ warehouse: 100, free: 91, coming: 0 });

    const trip = await manager.trips.create({ branchId, vehicleId: porter.id, date: DAY });

    await manager.trips.addOrders({ id: trip.id, orderIds: [ordered.id] });

    const loaded = await manager.trips.load({ id: trip.id });

    // The loading list: the truck, then each stop's lines as picked, by gate, and its packages.
    await expect(driver.trips.loadingList({ id: trip.id })).resolves.toMatchObject({
      plate: '02-12 ХӨА',
      driverId: 'driver',
      stops: [
        {
          orderNumber: ordered.number,
          packages: 2,
          lines: [
            { name: 'water', quantity: 6, gateName: 'Ундаа' },
            { name: 'milk', quantity: 3, gateName: 'Хөргүүр' },
          ],
        },
      ],
    });

    // 9 left on the truck; the shop owes what it took: 21,000 ₮, no cash yet.
    await expect(units()).resolves.toEqual({ warehouse: 91, free: 91, coming: 0 });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(21_000),
    });

    // The shop sends 1 milk back and pays 15,000 in cash; the 3,000 left is on its credit.
    const milkLine = picked.lines.find((line) => line.productId === milk);

    await driver.trips.deliver({
      id: trip.id,
      stopId: loaded.stops[0]?.id ?? '',
      refused: [{ lineId: milkLine?.id ?? '', quantity: 1, reason: 'unwanted' }],
      payments: [
        { method: 'cash', amount: tugrik(15_000) },
        { method: 'credit', amount: tugrik(3000) },
      ],
    });

    await expect(units()).resolves.toEqual({ warehouse: 91, free: 91, coming: 1 });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(3000),
    });

    const [refusal] = (await manager.returns.list({ orderId: ordered.id })).data;

    // The keeper checks the milk the driver brought back: fit, it is on sale again.
    await keeper.returns.checkIn({ id: refusal?.id ?? '' });
    await expect(units()).resolves.toEqual({ warehouse: 92, free: 92, coming: 0 });

    // The driver's own list says what they hand over tonight.
    await expect(driver.trips.finish({ id: trip.id })).resolves.toMatchObject({
      cashTaken: tugrik(15_000),
      cashLeft: tugrik(15_000),
      loadGrams: 0,
      unweighedLines: 2,
    });

    expect((await manager.fulfilment.board({ branchId, date: DAY })).alerts).toContainEqual(
      expect.objectContaining({ kind: 'cash_due', tripId: trip.id, detail: '₮15,000' }),
    );

    await expect(manager.trips.settlement({ id: trip.id })).resolves.toMatchObject({
      expected: tugrik(15_000),
      handed: 0,
      difference: tugrik(15_000),
      goodsOut: 0,
      settledAt: null,
    });

    // The driver hands 14,000 over: not settled while 1,000 is short, and never by themselves.
    await expect(
      clientAs(orgId, [PERMISSIONS.tripManage, PERMISSIONS.tripDrive], 'driver').trips.handover({
        id: trip.id,
        amount: tugrik(15_000),
      }),
    ).rejects.toMatchObject({ code: 'OWN_CASH' });

    const short = await cashier.trips.handover({
      id: trip.id,
      amount: tugrik(14_000),
      clientKey: 'count-1',
    });

    expect(short).toMatchObject({
      handed: tugrik(14_000),
      difference: tugrik(1000),
      settledAt: null,
    });
    await expect(
      cashier.trips.handover({ id: trip.id, amount: tugrik(14_000), clientKey: 'count-1' }),
    ).resolves.toMatchObject({ handed: tugrik(14_000) });
    await expect(
      cashier.trips.handover({ id: trip.id, amount: tugrik(2000) }),
    ).rejects.toMatchObject({ code: 'OVER' });

    await expect(driver.trips.list({ mine: true })).resolves.toMatchObject({
      items: [{ cashTaken: tugrik(15_000), cashLeft: tugrik(1000) }],
    });

    const board = await manager.fulfilment.board({ branchId, date: DAY });

    expect(board.alerts).toContainEqual(
      expect.objectContaining({ kind: 'cash_short', tripId: trip.id, detail: '₮1,000' }),
    );

    const settled = await cashier.trips.handover({ id: trip.id, amount: tugrik(1000) });

    expect(settled).toMatchObject({ handed: tugrik(15_000), difference: 0 });
    expect(settled.settledAt).toBeInstanceOf(Date);
    expect(settled.entries.map((entry) => [entry.kind, entry.amount])).toEqual([
      ['cash', tugrik(14_000)],
      ['cash', tugrik(1000)],
    ]);

    // Day end: 92 in the warehouse + 8 at the shop = 100; 15,000 paid + 3,000 owed = 18,000.
    const sold = await manager.orders.get({ id: ordered.id });
    const delivered = sold.lines.reduce((sum, line) => sum + line.quantity, 0) - 1;

    await expect(units()).resolves.toMatchObject({ warehouse: 92 });
    expect(92 + delivered).toBe(100);
    await expect(
      manager.reports.sales({ from: '2020-01-01', to: '2100-01-01' }),
    ).resolves.toMatchObject({
      // The shop's charge is not counted beside the money that paid it: 15,000 + 3,000 + 3,000.
      totals: {
        total: tugrik(21_000),
        cashAmount: tugrik(15_000),
        creditAmount: tugrik(3000),
        refunded: tugrik(3000),
      },
    });
    await expect(manager.credit.get({ companyId: shop })).resolves.toMatchObject({
      balance: tugrik(3000),
    });

    const { data } = await manager.credit.moves({ companyId: shop });

    // Taking the driver's cash in pays no debt again.
    expect(data.filter((move) => move.reason === 'repayment').map((move) => move.amount)).toEqual([
      -tugrik(15_000),
    ]);
  });
});
