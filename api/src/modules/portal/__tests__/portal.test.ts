import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { ebarimtReceipts, orders } from '#/db/schema.ts';
import { addDays, isoWeekday } from '#/days.ts';
import { fakeCore } from '#/test/core.ts';
import { type Client, clientAs, stockIn, storeIn } from '#/test/member.ts';
import { grantShop, shopperAs, storeIdOf } from '#/test/portal.ts';
import { type Depot, depot, pickAll } from '#/test/warehouse.ts';

const core = fakeCore();

/** Мөрөн агуулах runs the shop portal; Сэлэнгэ хүнс in its Wednesday zone may order through it. */
const shopIn = async (client: Client, orgId: string) => {
  const at = await depot(client);

  await client.places.update({ branchId: at.branchId, portalEnabled: true });

  const zone = await client.zones.create({
    code: 'ТӨВ',
    name: 'Төв бүс',
    branchId: at.branchId,
    deliveryDays: [3],
  });

  const shop = await storeIn(client, 'Сэлэнгэ хүнс', {
    creditLimit: 50_000_000,
    creditDays: 14,
    zoneId: zone.id,
  });

  return {
    at,
    zone,
    shop,
    storeId: await grantShop(client, orgId, { companyId: shop, customerId: 'owner-1' }),
  };
};

/** What PosAPI's answer leaves on a receipt it issued: this plugin's tests have no PosAPI. */
const issued = (orgId: string, orderId: string) =>
  withOrg(orgId, async (tx) => {
    const [order] = await tx
      .select({ total: orders.total, vat: orders.vat })
      .from(orders)
      .where(eq(orders.id, orderId));

    await tx
      .update(ebarimtReceipts)
      .set({
        status: 'success',
        billId: 'BILL-1',
        billDate: '2027-03-10 09:00:00',
        totalAmount: order?.total ?? 0,
        totalVat: order?.vat ?? 0,
        lottery: 'AB 12345678',
        qrData: 'qr',
      })
      .where(eq(ebarimtReceipts.referenceId, orderId));
  });

const productIn = async (
  client: Client,
  at: Depot,
  product: Parameters<Client['products']['create']>[0],
  quantity: number,
) => {
  const { id } = await client.products.create(product);

  if (quantity > 0) await stockIn(client, at.branchId, [{ productId: id, quantity }]);

  return id;
};

describe('the shop portal', () => {
  it('shows a customer only the stores their access names, with the next delivery and its cut-off', async () => {
    const orgId = 'org-portal-stores';
    const client = clientAs(orgId);
    const { zone, shop, storeId } = await shopIn(client, orgId);
    const other = await storeIn(client, 'Нараа');

    await grantShop(client, orgId, { companyId: shop, customerId: 'staff-1', role: 'staff' });

    const { items } = await shopperAs(orgId, 'owner-1').stores({});
    const [store] = items;

    expect(items).toMatchObject([
      {
        id: storeId,
        companyId: shop,
        name: 'Сэлэнгэ хүнс',
        status: 'active',
        role: 'owner',
        zoneId: zone.id,
        zoneName: 'Төв бүс',
        creditLimit: 50_000_000,
        creditDays: 14,
        alcoholLicensed: false,
      },
    ]);
    expect(isoWeekday(store?.nextDeliveryDate ?? '')).toBe(3);
    expect(store?.orderBy).toEqual(
      new Date(`${addDays(store?.nextDeliveryDate ?? '', -1)}T10:00:00Z`),
    );
    await expect(shopperAs(orgId, 'staff-1').store({ storeId })).resolves.toMatchObject({
      role: 'staff',
    });
    await expect(
      shopperAs(orgId, 'owner-1').store({ storeId: await storeIdOf(client, other) }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(shopperAs(orgId, 'stranger').stores({})).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    await expect(shopperAs('org-portal-elsewhere', 'owner-1').stores({})).resolves.toMatchObject({
      items: [],
    });
    await expect(shopperAs(orgId, null).stores({})).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  it('says what is in stock, low or out by what is free, and keeps alcohol from an unlicensed store', async () => {
    const orgId = 'org-portal-catalog';
    const client = clientAs(orgId);
    const { at, shop, storeId } = await shopIn(client, orgId);
    const shopper = shopperAs(orgId, 'owner-1');
    const drinks = await client.productCategories.create({ code: 'drinks', name: 'Ундаа' });

    const juice = await productIn(
      client,
      at,
      { code: 'juice', name: 'Жүржийн ундаа', price: 138_000, packSize: 6, categoryId: drinks.id },
      100,
    );

    const salt = await productIn(client, at, { code: 'salt', name: 'Давс', price: 12_000 }, 0);

    const vodka = await productIn(
      client,
      at,
      { code: 'vodka', name: 'Архи 0.5л', price: 2_500_000, alcohol: true },
      50,
    );

    await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      lines: [{ productId: at.flour, quantity: 90 }],
    });

    const { items } = await shopper.catalog({ storeId });
    const rowOf = (id: string) => items.find((row) => row.productId === id);

    expect(
      Object.fromEntries(items.map((row) => [row.code, [row.availability, row.allowed]])),
    ).toEqual({
      vodka: ['in_stock', false],
      flour: ['low', true],
      salt: ['out', true],
      juice: ['low', true],
      water: ['in_stock', true],
    });
    expect(rowOf(at.water)).toMatchObject({ unitPrice: 78_000, packSize: 12, unit: 'pcs' });
    expect(rowOf(juice)).toMatchObject({ categoryId: drinks.id, restockAt: null });
    expect(rowOf(salt)?.unitPrice).toBe(12_000);
    await expect(shopper.catalog({ storeId, categoryId: drinks.id })).resolves.toMatchObject({
      items: [{ productId: juice }],
    });
    await expect(shopper.catalog({ storeId, search: 'ус' })).resolves.toMatchObject({
      items: [{ productId: at.water }],
    });
    await expect(shopper.product({ storeId, productId: vodka })).resolves.toMatchObject({
      alcohol: true,
      allowed: false,
      description: '',
    });
    await expect(shopper.categories({ storeId })).resolves.toEqual({
      items: [{ id: drinks.id, code: 'drinks', name: 'Ундаа', parentId: null }],
    });
    await expect(
      shopper.orders.place({ storeId, lines: [{ productId: vodka, quantity: 1 }], payment: 'cod' }),
    ).rejects.toMatchObject({ status: 400 });
    await client.places.update({ branchId: at.branchId, portalEnabled: false });
    await expect(shopper.catalog({ storeId })).rejects.toMatchObject({ code: 'NO_WAREHOUSE' });
  });

  it('places an order that holds stock, follows it onto its truck, reads its receipt and cancels a draft', async () => {
    const orgId = 'org-portal-orders';
    const client = clientAs(orgId);
    const { at, shop, storeId } = await shopIn(client, orgId);
    const shopper = shopperAs(orgId, 'owner-1');
    const lines = [{ productId: at.water, quantity: 24 }];

    core.member('driver-1', 'Энхболд');
    await client.settings.set({ ebarimt: true });

    const placed = await shopper.orders.place({ storeId, lines, payment: 'cod', note: 'Үүдэнд' });
    const { nextDeliveryDate } = await shopper.store({ storeId });

    expect(placed).toMatchObject({
      kind: 'portal',
      status: 'draft',
      payment: 'cod',
      deliveryDate: nextDeliveryDate,
      total: 24 * 78_000,
      branchName: 'Мөрөн агуулах',
      gatesTotal: 0,
      tripPlate: null,
      lines: [
        {
          code: 'water',
          unit: 'pcs',
          packSize: 12,
          quantity: 24,
          requestedQuantity: 24,
          unitPrice: 78_000,
          amount: 24 * 78_000,
        },
      ],
    });
    await expect(client.stock.reservations({})).resolves.toMatchObject({
      items: [{ referenceId: placed.id, quantity: 24 }],
    });
    await expect(shopper.orders.receipt({ storeId, id: placed.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await client.orders.accept({ id: placed.id });
    await expect(shopper.orders.get({ storeId, id: placed.id })).resolves.toMatchObject({
      status: 'accepted',
      gatesTotal: 1,
      gatesDone: 0,
    });
    await pickAll(client, placed.id);

    const truck = await client.vehicles.create({
      plate: 'УНА 12-34',
      name: 'Портер',
      capacityKg: 2500,
      driverId: 'driver-1',
      branchId: at.branchId,
    });

    const trip = await client.trips.create({
      branchId: at.branchId,
      vehicleId: truck.id,
      date: nextDeliveryDate,
    });

    await client.trips.addOrders({ id: trip.id, orderIds: [placed.id] });
    await client.trips.load({ id: trip.id });

    const shipped = await shopper.orders.get({ storeId, id: placed.id });

    expect(shipped).toMatchObject({
      status: 'shipped',
      gatesDone: 1,
      packages: 1,
      tripPlate: 'УНА 12-34',
      tripVehicleName: 'Портер',
      tripDriverName: 'Энхболд',
      tripStopPosition: 1,
    });
    expect(shipped.tripLoadedAt).toBeInstanceOf(Date);
    await expect(shopper.orders.receipt({ storeId, id: placed.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await issued(orgId, placed.id);
    await expect(shopper.orders.receipt({ storeId, id: placed.id })).resolves.toEqual({
      number: placed.number,
      billId: 'BILL-1',
      billDate: '2027-03-10 09:00:00',
      totalAmount: placed.total,
      totalVat: (await client.orders.get({ id: placed.id })).vat,
      lottery: 'AB 12345678',
      qrData: 'qr',
    });

    const draft = await shopper.orders.place({ storeId, lines, payment: 'credit' });

    const taken = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      lines,
    });

    await expect(shopper.orders.cancel({ storeId, id: draft.id })).resolves.toMatchObject({
      status: 'cancelled',
    });
    await expect(shopper.orders.cancel({ storeId, id: placed.id })).rejects.toMatchObject({
      code: 'NOT_DRAFT',
    });
    await expect(shopper.orders.cancel({ storeId, id: taken.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(shopper.orders.list({ storeId })).resolves.toMatchObject({
      items: [
        { id: taken.id, kind: 'rep', status: 'draft' },
        { id: draft.id, status: 'cancelled' },
        { id: placed.id, status: 'shipped' },
      ],
    });
    await expect(client.stock.reservations({})).resolves.toMatchObject({
      items: [{ referenceId: taken.id }],
    });
    await expect(
      shopperAs(orgId, 'stranger').orders.get({ storeId, id: placed.id }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
