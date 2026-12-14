import { describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { type Client, clientAs, storeIn } from '#/test/member.ts';
import { acceptedOrder, type Depot, depot } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

const vehicleIn = async (client: Client, at: Depot, plate: string, capacityKg: number) =>
  (await client.vehicles.create({ plate, capacityKg, branchId: at.branchId })).id;

const sacks = (at: Depot, companyId: string, quantity: number) => ({
  companyId,
  lines: [{ productId: at.flour, quantity }],
});

describe('filling trips by zone', () => {
  it('puts the biggest orders first into their zone’s roomiest trip, opening trips on free vehicles', async () => {
    const client = clientAs('org-autofill');
    const at = await depot(client);
    const big = await vehicleIn(client, at, 'УНА 10-01', 300);
    const small = await vehicleIn(client, at, 'УНА 10-02', 100);

    const center = await client.zones.create({ code: 'ТӨВ', name: 'Төв', vehicleId: small });
    const west = await client.zones.create({ code: 'БАР', name: 'Баруун' });
    const near = await storeIn(client, 'Хүслэн', { zoneId: center.id });
    const far = await storeIn(client, 'Сэлэнгэ', { zoneId: west.id });

    const two = await acceptedOrder(client, at, sacks(at, near, 2));
    const three = await acceptedOrder(client, at, sacks(at, near, 3));
    const one = await acceptedOrder(client, at, sacks(at, near, 1));
    const eight = await acceptedOrder(client, at, sacks(at, far, 8));
    const later = await acceptedOrder(client, at, sacks(at, near, 1), { date: '2027-03-11' });

    const { items } = await client.trips.autofill({ branchId: at.branchId, date: DAY });

    expect(
      items.map((trip) => [trip.vehicleId, trip.zoneId, trip.stopsCount, trip.loadGrams]),
    ).toEqual([
      [big, west.id, 1, 200_000],
      [small, center.id, 2, 100_000],
    ]);

    const [westTrip, centerTrip] = items;
    const route = await client.trips.get({ id: centerTrip?.id ?? '' });

    expect(route.stops.map((stop) => stop.orderId)).toEqual([three.id, one.id]);
    await expect(client.trips.get({ id: westTrip?.id ?? '' })).resolves.toMatchObject({
      stops: [{ orderId: eight.id }],
    });
    await expect(client.trips.autofill({ branchId: at.branchId, date: DAY })).resolves.toEqual({
      items: [],
    });

    const medium = await vehicleIn(client, at, 'УНА 10-03', 60);
    const again = await client.trips.autofill({ branchId: at.branchId, date: DAY });

    expect(again.items.map((trip) => [trip.vehicleId, trip.zoneId, trip.stopsCount])).toEqual([
      [medium, center.id, 1],
    ]);
    await expect(client.trips.get({ id: again.items[0]?.id ?? '' })).resolves.toMatchObject({
      stops: [{ orderId: two.id }],
    });

    const { items: next } = await client.trips.autofill({
      branchId: at.branchId,
      date: '2027-03-11',
      zoneId: center.id,
    });

    expect(next.map((trip) => [trip.vehicleId, trip.stopsCount])).toEqual([[small, 1]]);
    await expect(client.trips.get({ id: next[0]?.id ?? '' })).resolves.toMatchObject({
      stops: [{ orderId: later.id }],
    });
  });
});

describe('the board with trips', () => {
  it('counts orders being picked and warns of a trip loaded past its vehicle', async () => {
    const client = clientAs('org-trip-board');
    const at = await depot(client);
    const shop = await storeIn(client, 'Од');
    const small = await vehicleIn(client, at, 'УНБ 89-01', 100);
    await acceptedOrder(client, at, sacks(at, shop, 1), { ready: false });
    const started = await acceptedOrder(client, at, sacks(at, shop, 1), { ready: false });
    const heavy = await acceptedOrder(client, at, sacks(at, shop, 6));
    const [list] = (await client.pickLists.list({ orderId: started.id })).items;
    const { lines } = await client.pickLists.get({ id: list?.id ?? '' });

    await client.pickLists.pick({
      id: list?.id ?? '',
      lineId: lines[0]?.id ?? '',
      pickedQuantity: 1,
    });

    const trip = await client.trips.create({ branchId: at.branchId, vehicleId: small, date: DAY });

    await client.trips.addOrders({ id: trip.id, orderIds: [heavy.id] });

    const board = await client.fulfilment.board({ branchId: at.branchId, date: DAY });

    expect(board).toMatchObject({ draft: 0, accepted: 1, picking: 1, ready: 1, shipped: 0 });
    expect(board.alerts).toEqual([
      {
        kind: 'overload',
        orderId: null,
        tripId: trip.id,
        companyId: null,
        title: 'УНБ 89-01',
        detail: '150 / 100 kg',
      },
    ]);
    await expect(
      client.fulfilment.board({ branchId: at.branchId, date: '2027-03-11' }),
    ).resolves.toMatchObject({ alerts: [] });
  });
});
