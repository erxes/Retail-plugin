import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { PERMISSION_SETS } from '#/roles.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, storeIn } from '#/test/member.ts';
import { acceptedOrder, depot } from '#/test/warehouse.ts';

fakeCore();

const DAY = '2027-03-10';

const driverSet = PERMISSION_SETS.find((set) => set.key === 'driver')?.permissions ?? [];

describe('delivery vehicles', () => {
  it('keeps one vehicle per plate, and one that made trips until it goes out of use', async () => {
    const client = clientAs('org-vehicles');
    const at = await depot(client);

    const porter = await client.vehicles.create({
      plate: ' уна 12-34 ',
      name: 'Портер',
      capacityKg: 2500,
      branchId: at.branchId,
    });

    expect(porter).toMatchObject({ plate: 'УНА 12-34', active: true, driverId: null });
    await expect(
      client.vehicles.create({ plate: 'УНА 12-34', capacityKg: 1000, branchId: at.branchId }),
    ).rejects.toMatchObject({ code: 'PLATE_TAKEN' });
    // A gate is a picking zone in the warehouse, no place a vehicle stands at.
    await expect(
      client.vehicles.create({ plate: 'УНБ 1', capacityKg: 1000, branchId: at.gate }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const bongo = await client.vehicles.create({
      plate: 'УНБ 89-01',
      capacityKg: 1000,
      branchId: at.branchId,
    });

    await expect(client.vehicles.update({ ...bongo, plate: 'уна 12-34' })).rejects.toMatchObject({
      code: 'PLATE_TAKEN',
    });

    const zone = await client.zones.create({ code: 'ТӨВ', name: 'Төв', vehicleId: porter.id });

    expect(zone.vehicleId).toBe(porter.id);
    await client.trips.create({ branchId: at.branchId, vehicleId: porter.id, date: DAY });
    await expect(client.vehicles.remove({ id: porter.id })).rejects.toMatchObject({
      code: 'HAS_TRIPS',
    });

    const parked = await client.vehicles.update({ ...porter, active: false });

    expect(parked.active).toBe(false);
    await expect(
      client.trips.create({ branchId: at.branchId, vehicleId: porter.id, date: DAY }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(client.vehicles.list({ active: true })).resolves.toMatchObject({
      items: [{ id: bongo.id }],
    });
    await expect(client.vehicles.remove({ id: bongo.id })).resolves.toEqual({ id: bongo.id });
    await expect(clientAs('org-vehicles-other').vehicles.list({})).resolves.toEqual({ items: [] });
    await expect(
      clientAs('org-vehicles', [PERMISSIONS.tripDrive]).vehicles.create({
        plate: 'УНГ 1',
        capacityKg: 500,
        branchId: at.branchId,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('a driver', () => {
  it('works only their own trips and reads the orders on them', async () => {
    const orgId = 'org-driver';
    const client = clientAs(orgId);
    const driver = clientAs(orgId, driverSet, 'driver-1');
    const at = await depot(client);
    const shop = await storeIn(client, 'Хүслэн', { creditLimit: 900_000_000, creditDays: 14 });

    const mine = await client.vehicles.create({
      plate: 'УНА 12-34',
      capacityKg: 2500,
      driverId: 'driver-1',
      branchId: at.branchId,
    });

    const theirs = await client.vehicles.create({
      plate: 'УНБ 89-01',
      capacityKg: 1000,
      driverId: 'driver-2',
      branchId: at.branchId,
    });

    const lines = [{ productId: at.water, quantity: 24 }];
    const onMine = await acceptedOrder(client, at, { companyId: shop, lines });
    const onTheirs = await acceptedOrder(client, at, { companyId: shop, lines });

    const trip = await client.trips.create({
      branchId: at.branchId,
      vehicleId: mine.id,
      date: DAY,
    });

    const other = await client.trips.create({
      branchId: at.branchId,
      vehicleId: theirs.id,
      date: DAY,
    });

    await client.trips.addOrders({ id: trip.id, orderIds: [onMine.id] });
    await client.trips.addOrders({ id: other.id, orderIds: [onTheirs.id] });
    await client.trips.load({ id: trip.id });
    await client.trips.load({ id: other.id });

    await expect(driver.trips.list({})).resolves.toMatchObject({ items: [{ id: trip.id }] });
    await expect(driver.trips.get({ id: other.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(driver.orders.get({ id: onMine.id })).resolves.toMatchObject({
      id: onMine.id,
      companyName: 'Хүслэн',
      lines: [{ code: 'water', packSize: 12, weightGrams: 500, gateId: at.gate }],
    });
    await expect(driver.orders.get({ id: onTheirs.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(driver.orders.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(driver.orders.deliver({ id: onTheirs.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(driver.trips.load({ id: trip.id })).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const [stop] = (await driver.trips.get({ id: trip.id })).stops;

    const cash = { method: 'cash' as const, amount: 500_000 };

    // Cash on delivery is paid whole: short, only a manager hands it over.
    await expect(
      driver.trips.deliver({ id: trip.id, stopId: stop?.id ?? '', payments: [cash] }),
    ).rejects.toMatchObject({ code: 'PAYMENT_REFUSED' });
    await expect(
      driver.trips.deliver({
        id: trip.id,
        stopId: stop?.id ?? '',
        payments: [cash, { method: 'credit', amount: onMine.total - 500_000 }],
      }),
    ).resolves.toMatchObject({ orderStatus: 'delivered', collected: 500_000 });
    await expect(driver.trips.finish({ id: trip.id })).resolves.toMatchObject({ status: 'done' });
    await expect(driver.trips.finish({ id: other.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
