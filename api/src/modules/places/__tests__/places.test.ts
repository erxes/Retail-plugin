import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, companyIn, productIn, sorted, stockIn } from '#/test/member.ts';

const core = fakeCore();

describe('places', () => {
  it('opens a warehouse with its gates in core, takes an existing branch as a store', async () => {
    const manager = clientAs('org-places');

    const warehouse = await manager.places.open({
      kind: 'warehouse',
      name: 'Мөрөн агуулах',
      code: 'MRN',
      gates: [{ name: 'Архи, ус ундаа' }, { name: 'Хөргүүр', keeperId: 'keeper-cold' }],
    });

    expect(warehouse).toMatchObject({
      kind: 'warehouse',
      name: 'Мөрөн агуулах',
      code: 'MRN',
      parentBranchId: null,
      createdBy: 'user-org-places',
      gates: [
        { kind: 'gate', name: 'Архи, ус ундаа', parentBranchId: warehouse.branchId, position: 0 },
        { kind: 'gate', name: 'Хөргүүр', keeperId: 'keeper-cold', position: 1 },
      ],
    });
    expect(warehouse).not.toHaveProperty('orgId');

    const hall = core.branch('Төв дэлгүүр');

    const store = await manager.places.open({
      kind: 'store',
      branchId: hall,
      posEnabled: true,
      sourceBranchId: warehouse.branchId,
    });

    expect(store).toMatchObject({
      branchId: hall,
      kind: 'store',
      name: 'Төв дэлгүүр',
      posEnabled: true,
      sourceBranchId: warehouse.branchId,
      gates: [],
    });
    await expect(manager.places.open({ kind: 'store', branchId: hall })).rejects.toMatchObject({
      code: 'PLACE_TAKEN',
    });
    await expect(
      manager.places.open({ kind: 'store', name: 'Танхим', gates: [{ name: 'Хаалга' }] }),
    ).rejects.toMatchObject({ status: 400 });

    const gate = await manager.places.addGate({
      warehouseBranchId: warehouse.branchId,
      name: 'Жижиглэн',
    });

    expect(gate).toMatchObject({ kind: 'gate', name: 'Жижиглэн', position: 2 });
    await expect(
      manager.places.addGate({ warehouseBranchId: hall, name: 'Хаалга' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      manager.places.update({ branchId: gate.branchId, keeperId: 'keeper-retail' }),
    ).resolves.toMatchObject({ keeperId: 'keeper-retail', name: 'Жижиглэн' });

    const gates = await manager.places.list({ kind: 'gate' });

    expect(gates.items.map((one) => one.name)).toEqual(['Архи, ус ундаа', 'Хөргүүр', 'Жижиглэн']);
    await expect(clientAs('org-places-other').places.list({})).resolves.toEqual({ items: [] });
    await expect(
      clientAs('org-places', [PERMISSIONS.stockView]).places.open({ kind: 'store', name: 'Шинэ' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('puts products at gates: goods coming in land there, holds and the catalog follow', async () => {
    const client = clientAs('org-placing');

    const warehouse = await client.places.open({
      kind: 'warehouse',
      name: 'Агуулах',
      gates: [{ name: 'Ундаа' }, { name: 'Хөргүүр' }],
    });

    const [drinks, cold] = warehouse.gates.map((gate) => gate.branchId);
    const water = await productIn(client, 'water', 780_000);
    const milk = await productIn(client, 'milk', 450_000);
    const flour = await productIn(client, 'flour', 4_850_000);
    const placed = { warehouseBranchId: warehouse.branchId };

    if (!drinks || !cold) throw new Error('two gates');

    await expect(
      client.productPlaces.set({ ...placed, gateBranchId: drinks, productIds: [water] }),
    ).resolves.toEqual({ count: 1 });
    await client.productPlaces.set({ ...placed, gateBranchId: cold, productIds: [milk] });
    await expect(
      client.productPlaces.set({ ...placed, gateBranchId: warehouse.branchId, productIds: [milk] }),
    ).rejects.toMatchObject({ status: 400 });

    const at = async (gateBranchId: string) =>
      (await client.productPlaces.list({ ...placed, gateBranchId })).items.map(
        (row) => row.productId,
      );

    await expect(at(drinks)).resolves.toEqual([water]);
    await expect(at(warehouse.branchId)).resolves.toEqual([flour]);
    await expect(
      client.productPlaces.list({
        ...placed,
        filter: JSON.stringify({
          match: 'all',
          rules: [{ path: 'subject.gateBranchId', op: 'in', value: [cold, warehouse.branchId] }],
        }),
      }),
    ).resolves.toMatchObject({ items: [{ productId: flour }, { productId: milk }] });

    await stockIn(client, warehouse.branchId, [
      { productId: water, quantity: 100, unitCost: 500_000 },
      { productId: milk, quantity: 50, unitCost: 300_000 },
      { productId: flour, quantity: 20, unitCost: 4_000_000 },
    ]);

    await expect(balanceOf(client, water, drinks)).resolves.toMatchObject({ quantity: 100 });
    await expect(balanceOf(client, milk, cold)).resolves.toMatchObject({ quantity: 50 });
    await expect(balanceOf(client, flour, warehouse.branchId)).resolves.toMatchObject({
      quantity: 20,
    });

    const supplier = await companyIn(client, 'Ус ХХК');

    const purchase = await client.purchaseOrders.create({
      supplierId: supplier,
      branchId: warehouse.branchId,
      expectedAt: new Date('2027-02-01T00:00:00Z'),
      lines: [
        { productId: water, quantity: 10, unitCost: 500_000 },
        { productId: milk, quantity: 30, unitCost: 300_000 },
      ],
    });

    await client.purchaseOrders.send({ id: purchase.id });
    await client.purchaseOrders.receive({
      id: purchase.id,
      lines: [{ productId: water, quantity: 10 }],
    });

    await expect(balanceOf(client, water, drinks)).resolves.toMatchObject({ quantity: 110 });

    const shop = await client.places.open({ kind: 'store', name: 'Танхим' });

    await stockIn(client, shop.branchId, [{ productId: milk, quantity: 5, unitCost: 300_000 }]);

    const moved = await client.stockDocuments.create({
      kind: 'transfer',
      branchId: shop.branchId,
      toBranchId: warehouse.branchId,
      lines: [{ productId: milk, quantity: 5 }],
    });

    await client.stockDocuments.post({ id: moved.id });
    await expect(balanceOf(client, milk, cold)).resolves.toMatchObject({ quantity: 55 });
    await expect(balanceOf(client, milk, shop.branchId)).resolves.toMatchObject({ quantity: 0 });

    const order = await client.orders.create({
      kind: 'rep',
      branchId: warehouse.branchId,
      lines: [
        { productId: water, quantity: 5 },
        { productId: flour, quantity: 2 },
      ],
    });

    const held = await client.stock.reservations({});

    expect(sorted(held.items.map((row) => [row.productId, row.branchId, row.quantity]))).toEqual(
      sorted([
        [flour, warehouse.branchId, 2],
        [water, drinks, 5],
      ]),
    );
    expect(held.items[0]).toMatchObject({ referenceId: order.id });

    const { items } = await client.catalog.list({ branchId: warehouse.branchId });
    const row = (productId: string) => items.find((one) => one.productId === productId);

    expect(row(water)).toMatchObject({
      onHand: 110,
      free: 105,
      gateBranchId: drinks,
      unitPrice: 780_000,
      restockAt: null,
    });
    expect(row(milk)).toMatchObject({
      onHand: 55,
      free: 55,
      gateBranchId: cold,
      restockAt: new Date('2027-02-01T00:00:00Z'),
    });
    expect(row(flour)).toMatchObject({ onHand: 20, free: 18, gateBranchId: null });

    await expect(
      client.productPlaces.set({ ...placed, gateBranchId: null, productIds: [water] }),
    ).resolves.toEqual({ count: 1 });
    await expect(at(warehouse.branchId)).resolves.toEqual([flour, water]);
  });

  it('shows a brand rep only their suppliers’ goods', async () => {
    const manager = clientAs('org-brands');
    const warehouse = await manager.places.open({ kind: 'warehouse', name: 'Брэнд агуулах' });
    const cola = await companyIn(manager, 'Кока Кола');
    const fanta = await manager.products.create({ code: 'fanta', name: 'fanta', supplierId: cola });

    await productIn(manager, 'bread', 100_000);
    await manager.reps.save({
      userId: 'brand-rep',
      branchId: warehouse.branchId,
      supplierIds: [cola],
    });

    const brandRep = clientAs('org-brands', [PERMISSIONS.productView], 'brand-rep');
    const { items } = await brandRep.catalog.list({ branchId: warehouse.branchId });

    expect(items.map((one) => one.productId)).toEqual([fanta.id]);
    expect(items[0]).toMatchObject({ supplierId: cola, unitPrice: null, onHand: 0 });
    await expect(manager.catalog.list({ branchId: warehouse.branchId })).resolves.toMatchObject({
      items: [{ code: 'bread' }, { code: 'fanta' }],
    });
    await expect(manager.companies.remove({ id: cola })).rejects.toMatchObject({ code: 'IN_USE' });
  });
});
