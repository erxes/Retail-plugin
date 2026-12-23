import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { core } from '#/core.ts';
import { balanceOf, clientAs, placeAt, productIn, stockIn } from '#/test/member.ts';

/** More than core lists in fifty pages: a distributor's catalog has thirteen thousand. */
const MANY = 5200;

const importMany = async (orgId: string) => {
  const products = core.forOrg(orgId).products;

  await Promise.all(
    Array.from({ length: MANY }, (_, index) =>
      products.create({ kind: 'goods', name: `Бараа ${index}`, code: `M-${index}` }),
    ),
  );
};

afterEach(() => {
  vi.useRealTimers();
});

describe('a catalog of thousands', () => {
  it('finds its oldest product everywhere: catalog, gates, balances, reports', async () => {
    const orgId = 'org-big';
    const client = clientAs(orgId);
    const warehouse = await placeAt(client, 'big-warehouse', 'warehouse');
    const oldest = await productIn(client, 'Хамгийн анхны', 100_000);

    await importMany(orgId);
    await stockIn(client, warehouse.branchId, [{ productId: oldest, quantity: 30 }]);

    // The place's own goods come first, however old: a rep's phone reads only them.
    await expect(
      client.catalog.list({ branchId: warehouse.branchId, limit: 1 }),
    ).resolves.toMatchObject({
      items: [{ productId: oldest, onHand: 30, unitPrice: 100_000 }],
      totalCount: MANY + 1,
    });
    await expect(
      client.catalog.list({ branchId: warehouse.branchId, stocked: true }),
    ).resolves.toMatchObject({ items: [{ productId: oldest }], nextCursor: null, totalCount: 1 });
    await expect(
      client.catalog.list({ branchId: warehouse.branchId, search: 'анхны хамгийн' }),
    ).resolves.toMatchObject({ items: [{ productId: oldest }], totalCount: 1 });

    await expect(
      client.productPlaces.list({ warehouseBranchId: warehouse.branchId, limit: 1 }),
    ).resolves.toMatchObject({ totalCount: MANY + 1 });
    await expect(client.stock.balances({ branchId: warehouse.branchId })).resolves.toMatchObject({
      items: [{ productId: oldest, quantity: 30, free: 30 }],
      nextCursor: null,
    });
    await expect(client.dashboard.overview({})).resolves.toMatchObject({
      stock: { units: 30, inStock: 1 },
    });

    const today = new Date().toISOString().slice(0, 10);

    await expect(client.reports.movement({ from: today, to: today })).resolves.toMatchObject([
      { productId: oldest, received: 30, closingUnits: 30 },
    ]);
  }, 60_000);

  it('sees within seconds what others change in core’s catalog', async () => {
    const orgId = 'org-big-changes';
    const client = clientAs(orgId);
    const shop = await placeAt(client, 'changes-shop');
    const milk = await productIn(client, 'milk');
    const bread = await productIn(client, 'bread');

    const codes = async () =>
      (await client.catalog.list({ branchId: shop.branchId })).items.map((one) => one.code);

    await expect(codes()).resolves.toEqual(['bread', 'milk']);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
    await core.forOrg(orgId).products.update({ id: milk, code: 'cream', name: 'cream' });
    await core.forOrg(orgId).products.create({ kind: 'goods', name: 'apple', code: 'apple' });
    await expect(codes()).resolves.toEqual(['apple', 'bread', 'cream']);

    vi.setSystemTime(Date.now() + 60_000);
    await core.forOrg(orgId).products.archive({ id: bread });
    await expect(codes()).resolves.toEqual(['apple', 'cream']);

    // What retail changes itself shows at once.
    await client.products.setStatus({ id: bread, status: 'active' });
    await expect(codes()).resolves.toEqual(['apple', 'bread', 'cream']);
  });

  it('counts a product held by an order, or on its way, at a place that has none', async () => {
    const client = clientAs('org-big-held');
    const warehouse = await placeAt(client, 'held-warehouse', 'warehouse');
    const store = await placeAt(client, 'held-store');
    const water = await productIn(client, 'water', 100_000);

    await client.orders.create({
      kind: 'rep',
      branchId: store.branchId,
      lines: [{ productId: water, quantity: 2 }],
    });
    await expect(client.stock.balances({ branchId: store.branchId })).resolves.toMatchObject({
      items: [{ productId: water, quantity: 0, reserved: 2, free: -2 }],
    });

    await stockIn(client, warehouse.branchId, [{ productId: water, quantity: 5 }]);
    await expect(balanceOf(client, water, warehouse.branchId)).resolves.toMatchObject({
      quantity: 5,
      free: 5,
    });
  });
});
