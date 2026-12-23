import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, type Client, clientAs, sorted, storeIn } from '#/test/member.ts';
import { acceptedOrder, type Depot, depot, pickAll } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

const truck = (client: Client, at: Depot, plate: string, capacityKg: number) =>
  client.vehicles.create({
    plate,
    name: 'Портер',
    capacityKg,
    driverId: 'driver-1',
    branchId: at.branchId,
  });

const shopIn = async (client: Client, name: string) => {
  const zone = await client.zones.create({ code: `Z-${name}`, name });

  const companyId = await storeIn(client, name, {
    creditLimit: 900_000_000,
    creditDays: 14,
    zoneId: zone.id,
  });

  await client.companies.update({
    id: companyId,
    primaryName: name,
    primaryPhone: '99112233',
    address: 'Мөрөн, 3-р баг',
  });

  return companyId;
};

describe('a delivery trip', () => {
  it('takes accepted orders, moves and drops stops, and keeps an order on one open trip', async () => {
    const client = clientAs('org-trip-plan');
    const at = await depot(client);
    const porter = await truck(client, at, 'уна  12-34', 2500);
    const bongo = await truck(client, at, 'УНБ 89-01', 1000);
    const shop = await shopIn(client, 'Хүслэн');

    const water = await acceptedOrder(
      client,
      at,
      { companyId: shop, lines: [{ productId: at.water, quantity: 120 }] },
      { ready: false },
    );

    const flour = await acceptedOrder(
      client,
      at,
      { companyId: shop, lines: [{ productId: at.flour, quantity: 2 }] },
      { ready: false },
    );

    const more = await acceptedOrder(
      client,
      at,
      { companyId: shop, lines: [{ productId: at.water, quantity: 60 }] },
      { ready: false },
    );

    const draft = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      lines: [{ productId: at.flour, quantity: 1 }],
    });

    expect(porter).toMatchObject({ plate: 'УНА 12-34', capacityKg: 2500, active: true });

    const trip = await client.trips.create({
      branchId: at.branchId,
      vehicleId: porter.id,
      date: DAY,
    });

    expect(trip).toMatchObject({
      number: 'РС-000001',
      status: 'planned',
      driverId: 'driver-1',
      plate: 'УНА 12-34',
      capacityKg: 2500,
      stops: [],
    });

    const planned = await client.trips.addOrders({
      id: trip.id,
      orderIds: [water.id, flour.id, more.id, water.id],
    });

    expect(planned).toMatchObject({ stopsCount: 3, readyCount: 0, loadGrams: 140_000 });
    expect(planned.stops.map((stop) => [stop.position, stop.orderId, stop.weightGrams])).toEqual([
      [1, water.id, 60_000],
      [2, flour.id, 50_000],
      [3, more.id, 30_000],
    ]);
    expect(planned.stops[0]).toMatchObject({
      companyName: 'Хүслэн',
      phone: '99112233',
      address: 'Мөрөн, 3-р баг',
      payment: 'cod',
      orderStatus: 'accepted',
      ready: false,
      deliveredAt: null,
    });
    await expect(
      client.trips.addOrders({ id: trip.id, orderIds: [draft.id] }),
    ).rejects.toMatchObject({ code: 'NOT_ACCEPTED' });

    const last = planned.stops[2]?.id ?? '';
    const moved = await client.trips.moveStop({ id: trip.id, stopId: last, position: 1 });

    expect(moved.stops.map((stop) => stop.orderId)).toEqual([more.id, water.id, flour.id]);

    const dropped = await client.trips.removeOrder({ id: trip.id, orderId: water.id });
    const waiting = await client.orders.list({ status: 'accepted', onTrip: false });

    expect(waiting.items.map((order) => order.id)).toEqual([water.id]);

    expect(dropped.stops.map((stop) => [stop.position, stop.orderId])).toEqual([
      [1, more.id],
      [2, flour.id],
    ]);

    const other = await client.trips.create({
      branchId: at.branchId,
      vehicleId: bongo.id,
      date: DAY,
    });

    await expect(
      client.trips.addOrders({ id: other.id, orderIds: [flour.id] }),
    ).rejects.toMatchObject({ code: 'ON_TRIP' });
    await pickAll(client, flour.id);
    await expect(client.orders.ship({ id: flour.id })).rejects.toMatchObject({
      code: 'ON_TRIP',
    });
    await client.orders.cancel({ id: more.id });
    await expect(client.trips.get({ id: trip.id })).resolves.toMatchObject({
      stopsCount: 1,
      readyCount: 1,
      stops: [{ position: 1, orderId: flour.id, ready: true }],
    });
    await expect(client.trips.remove({ id: other.id })).resolves.toEqual({ id: other.id });
    await expect(clientAs('org-trip-other').trips.list({})).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    await expect(
      clientAs('org-trip-plan', [PERMISSIONS.orderView]).trips.list({}),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('loads once every stop is picked, delivers each stop and finishes when none is on the road', async () => {
    const client = clientAs('org-trip-run');
    const at = await depot(client);
    const porter = await truck(client, at, 'УНА 12-34', 2500);
    const shop = await shopIn(client, 'Нараа');
    const lines = [{ productId: at.water, quantity: 120 }];
    const paid = await acceptedOrder(client, at, { companyId: shop, lines }, { payment: 'credit' });

    const refused = await acceptedOrder(
      client,
      at,
      { companyId: shop, lines: [{ productId: at.flour, quantity: 2 }] },
      { ready: false },
    );

    const trip = await client.trips.create({
      branchId: at.branchId,
      vehicleId: porter.id,
      date: DAY,
    });

    await client.trips.addOrders({ id: trip.id, orderIds: [paid.id, refused.id] });
    await expect(client.trips.load({ id: trip.id })).rejects.toMatchObject({ code: 'NOT_READY' });
    await pickAll(client, refused.id);

    const loaded = await client.trips.load({ id: trip.id });

    expect(loaded).toMatchObject({ status: 'loaded', readyCount: 2, packages: 2 });
    expect(loaded.loadedAt).toBeInstanceOf(Date);
    expect(loaded.stops.map((stop) => stop.orderStatus)).toEqual(['shipped', 'shipped']);
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1080,
    });
    await expect(
      client.trips.addOrders({ id: trip.id, orderIds: [paid.id] }),
    ).rejects.toMatchObject({ code: 'WRONG_STATUS' });
    await expect(client.trips.finish({ id: trip.id })).rejects.toMatchObject({
      code: 'NOT_DELIVERED',
    });

    const [first, second] = loaded.stops;
    const [waterLine] = (await client.orders.get({ id: paid.id })).lines;

    const delivered = await client.trips.deliver({
      id: trip.id,
      stopId: first?.id ?? '',
      payments: [{ method: 'cash', amount: 1_000_000 }],
      refused: [{ lineId: waterLine?.id ?? '', quantity: 12, reason: 'damaged' }],
    });

    expect(delivered).toMatchObject({ orderStatus: 'delivered', collected: 1_000_000 });
    expect(delivered.deliveredAt).toBeInstanceOf(Date);
    // The refused box rides back: on its way until a keeper counts it in.
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1080,
      coming: 12,
    });

    const [back] = (await client.returns.list({ orderId: paid.id })).data;

    await client.returns.checkIn({ id: back?.id ?? '' });
    await expect(balanceOf(client, at.water, at.branchId)).resolves.toMatchObject({
      quantity: 1092,
      coming: 0,
    });

    const { data } = await client.credit.moves({ companyId: shop });

    expect(sorted(data.map((move) => [move.reason, move.amount]))).toEqual(
      sorted([
        ['charge', paid.total],
        ['charge', 2 * 4_500_000],
        ['repayment', -1_000_000],
        ['return', -12 * 78_000],
      ]),
    );

    const [flourLine] = (await client.orders.get({ id: refused.id })).lines;

    await client.trips.deliver({
      id: trip.id,
      stopId: second?.id ?? '',
      refused: [{ lineId: flourLine?.id ?? '', quantity: 2, reason: 'unwanted' }],
    });

    const done = await client.trips.finish({ id: trip.id });

    expect(done).toMatchObject({ status: 'done' });
    expect(done.doneAt).toBeInstanceOf(Date);
    expect(done.stops.map((stop) => [stop.orderStatus, stop.collected])).toEqual([
      ['delivered', 1_000_000],
      ['delivered', 0],
    ]);
    await expect(client.trips.remove({ id: trip.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });

    // The cash is in, the flour turned away is not counted in yet: the trip stays open for it.
    const cashier = clientAs('org-trip-run', undefined, 'cashier');

    await expect(cashier.trips.handover({ id: trip.id, amount: 1_000_000 })).resolves.toMatchObject(
      { difference: 0, goodsOut: 2, settledAt: null },
    );

    const [flourBack] = (await client.returns.list({ orderId: refused.id })).data;

    await client.returns.checkIn({ id: flourBack?.id ?? '' });

    const settled = await client.trips.settlement({ id: trip.id });

    expect(settled).toMatchObject({ goodsOut: 0 });
    expect(settled.settledAt).toBeInstanceOf(Date);
  });
});
