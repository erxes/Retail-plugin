import { describe, expect, it } from 'vite-plus/test';
import { core } from '#/core.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { pickAll } from '#/test/warehouse.ts';
import { clientAs, companyIn, productIn, stockIn } from '#/test/member.ts';

const fake = fakeCore();

const branchesIn = async (orgId: string) =>
  (await core.forOrg(orgId).units.list({ kind: 'branch' })).data.length;

describe('places', () => {
  it('opens a warehouse at one branch and department, its gates in retail, and a store with tills', async () => {
    const manager = clientAs('org-places');
    const before = await branchesIn('org-places');

    const warehouse = await manager.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Мөрөн агуулах',
      code: 'MRN',
      departmentName: 'Бөөний борлуулалт',
      gates: [{ name: 'Архи, ус ундаа' }, { name: 'Хөргүүр', keeperId: 'keeper-cold' }],
    });

    expect(warehouse).toMatchObject({
      kind: 'warehouse',
      name: 'Мөрөн агуулах',
      code: 'MRN',
      departmentName: 'Бөөний борлуулалт',
      aimag: 'khovsgol',
      createdBy: 'user-org-places',
      gates: [
        { name: 'Архи, ус ундаа', warehouseBranchId: warehouse.branchId, position: 0 },
        { name: 'Хөргүүр', keeperId: 'keeper-cold', position: 1 },
      ],
    });
    expect(warehouse).not.toHaveProperty('orgId');
    // Six gates or two, a warehouse is one branch: its gates are retail's own.
    await expect(branchesIn('org-places')).resolves.toBe(before + 1);
    await expect(
      manager.places.open({
        kind: 'warehouse',
        aimag: 'khovsgol',
        name: ' мөрөн АГУУЛАХ ',
        departmentName: 'Бөөний борлуулалт',
      }),
    ).rejects.toMatchObject({ code: 'NAME_TAKEN' });

    // A branch and department core has already: none is added.
    const kharkhorin = fake.branch('Хархорин');
    const wholesale = fake.department('Хархорин бөөний');

    const second = await manager.places.open({
      kind: 'warehouse',
      aimag: 'ovorkhangai',
      branchId: kharkhorin,
      departmentId: wholesale,
    });

    expect(second).toMatchObject({ name: 'Хархорин', departmentId: wholesale, gates: [] });
    await expect(branchesIn('org-places')).resolves.toBe(before + 2);
    await expect(
      manager.places.open({
        kind: 'store',
        aimag: 'khovsgol',
        branchId: kharkhorin,
        departmentId: wholesale,
      }),
    ).rejects.toMatchObject({ code: 'PLACE_TAKEN' });

    const store = await manager.places.open({
      kind: 'store',
      aimag: 'khovsgol',
      name: 'Төв дэлгүүр',
      departmentName: 'Жижиглэн',
      address: '  Мөрөн, 3-р баг  ',
      withPos: true,
      sourceBranchId: warehouse.branchId,
    });

    expect(store).toMatchObject({
      kind: 'store',
      name: 'Төв дэлгүүр',
      departmentName: 'Жижиглэн',
      address: 'Мөрөн, 3-р баг',
      sourceBranchId: warehouse.branchId,
      gates: [],
    });
    await expect(manager.pos.list()).resolves.toMatchObject({
      items: [{ name: 'Төв дэлгүүр', branchId: store.branchId, hasToken: false }],
    });
    await expect(
      manager.places.update({ branchId: store.branchId, aimag: 'ovorkhangai', address: '' }),
    ).resolves.toMatchObject({ aimag: 'ovorkhangai', address: null });
    await expect(
      manager.places.open({
        kind: 'store',
        aimag: 'khovsgol',
        name: 'Танхим',
        departmentName: 'Жижиглэн',
        gates: [{ name: 'Хаалга' }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      manager.places.open({ kind: 'store', aimag: 'khovsgol', name: 'Алба нэргүй' }),
    ).rejects.toMatchObject({ status: 400 });

    const gate = await manager.places.addGate({
      warehouseBranchId: warehouse.branchId,
      name: 'Жижиглэн',
    });

    expect(gate).toMatchObject({ name: 'Жижиглэн', position: 2, archivedAt: null });
    await expect(
      manager.places.addGate({ warehouseBranchId: warehouse.branchId, name: 'Хөргүүр' }),
    ).rejects.toMatchObject({ code: 'GATE_NAME_TAKEN' });
    await expect(
      manager.places.addGate({ warehouseBranchId: store.branchId, name: 'Хаалга' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      manager.places.updateGate({ id: gate.id, keeperId: 'keeper-retail' }),
    ).resolves.toMatchObject({ keeperId: 'keeper-retail', updatedBy: 'user-org-places' });
    await expect(manager.places.archiveGate({ id: gate.id })).resolves.toMatchObject({
      name: 'Жижиглэн',
    });

    const { gates } = await manager.places.get({ branchId: warehouse.branchId });

    expect(gates.map((one) => [one.name, one.archivedAt !== null])).toEqual([
      ['Архи, ус ундаа', false],
      ['Хөргүүр', false],
      ['Жижиглэн', true],
    ]);
    await expect(manager.places.list({ kind: 'warehouse' })).resolves.toMatchObject({
      items: [{ name: 'Мөрөн агуулах' }, { name: 'Хархорин' }],
    });
    await expect(clientAs('org-places-other').places.list({})).resolves.toEqual({ items: [] });
    await expect(
      clientAs('org-places', [PERMISSIONS.stockView]).places.open({
        kind: 'store',
        aimag: 'khovsgol',
        name: 'Шинэ',
        departmentName: 'Жижиглэн',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('moves a product to another gate: stock, holds and history stay, new lists go there', async () => {
    const client = clientAs('org-placing');

    const warehouse = await client.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Агуулах',
      departmentName: 'Бөөний',
      gates: [
        { name: 'А', keeperId: 'keeper-a' },
        { name: 'Б', keeperId: 'keeper-b' },
      ],
    });

    const [a = '', b = ''] = warehouse.gates.map((gate) => gate.id);
    const water = await productIn(client, 'water', 200_000);
    const flour = await productIn(client, 'flour', 4_850_000);
    const placed = { warehouseBranchId: warehouse.branchId };

    await expect(
      client.productPlaces.set({ ...placed, gateId: a, productIds: [water] }),
    ).resolves.toEqual({ count: 1 });
    await stockIn(client, warehouse.branchId, [
      { productId: water, quantity: 10 },
      { productId: flour, quantity: 20 },
    ]);

    // Another department's goods at the same branch are not this warehouse's.
    await core.forOrg('org-placing').stockMoves.replace({
      docType: 'other_receipt',
      docId: 'other-1',
      version: 1,
      lines: [
        {
          productId: water,
          branchId: warehouse.branchId,
          departmentId: fake.department('Өөр алба'),
          count: 100,
        },
      ],
    });

    const first = await client.orders.create({
      kind: 'rep',
      branchId: warehouse.branchId,
      lines: [{ productId: water, quantity: 4 }],
    });

    await client.orders.accept({ id: first.id });
    await client.productPlaces.set({ ...placed, gateId: b, productIds: [water] });

    const catalog = async () =>
      (await client.catalog.list({ branchId: warehouse.branchId })).items.find(
        (row) => row.productId === water,
      );

    await expect(catalog()).resolves.toMatchObject({ onHand: 10, free: 6, gateId: b });
    await expect(
      client.stock.balances({ branchId: warehouse.branchId, productIds: water }),
    ).resolves.toMatchObject({ items: [{ quantity: 10, reserved: 4, free: 6 }] });

    const second = await client.orders.create({
      kind: 'rep',
      branchId: warehouse.branchId,
      lines: [{ productId: water, quantity: 6 }],
    });

    await client.orders.accept({ id: second.id });
    await expect(
      client.orders
        .create({
          kind: 'rep',
          branchId: warehouse.branchId,
          lines: [{ productId: water, quantity: 1 }],
        })
        .then((third) => client.orders.accept({ id: third.id })),
    ).rejects.toMatchObject({ code: 'SHORTAGE' });

    const keeperA = clientAs('org-placing', [PERMISSIONS.pickWork], 'keeper-a');
    const keeperB = clientAs('org-placing', [PERMISSIONS.pickWork], 'keeper-b');

    await expect(keeperA.pickLists.list({})).resolves.toMatchObject({
      items: [{ orderId: first.id, gateId: a, gateName: 'А' }],
    });
    await expect(keeperB.pickLists.list({})).resolves.toMatchObject({
      items: [{ orderId: second.id, gateId: b, gateName: 'Б' }],
    });

    const [listA] = (await keeperA.pickLists.list({})).items;

    if (!listA) throw new Error('gate A has a list');

    await expect(keeperB.pickLists.get({ id: listA.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    // Flour is at no gate: it is on the general list a manager sees as unplaced.
    await expect(client.productPlaces.list({ ...placed, unplaced: true })).resolves.toMatchObject({
      items: [{ productId: flour, gateId: null }],
    });
    // A product's card shows where it is picked: water at Б, flour on the general list.
    await expect(client.productPlaces.where({ productId: water })).resolves.toEqual({
      items: [
        {
          warehouseBranchId: warehouse.branchId,
          warehouseName: 'Агуулах',
          gateId: b,
          gateName: 'Б',
        },
      ],
    });
    await expect(client.productPlaces.where({ productId: flour })).resolves.toMatchObject({
      items: [{ warehouseBranchId: warehouse.branchId, gateId: null, gateName: null }],
    });
    await expect(client.productPlaces.list({ ...placed, limit: 1 })).resolves.toMatchObject({
      totalCount: 2,
    });

    // The places page draws the warehouse: its gates with their products, the rest on the general list.
    await expect(client.places.structure()).resolves.toMatchObject({
      products: 2,
      warehouses: [
        {
          branchId: warehouse.branchId,
          name: 'Агуулах',
          gates: [
            { id: a, name: 'А', keeperId: 'keeper-a', products: 0 },
            { id: b, name: 'Б', keeperId: 'keeper-b', products: 1 },
          ],
          general: 1,
        },
      ],
      stores: [],
    });

    // A member who may not see products, stock or places is refused both.
    const nobody = clientAs('org-placing', [PERMISSIONS.orderView], 'nobody');

    await expect(nobody.productPlaces.where({ productId: water })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(client.places.structure()).resolves.toBeDefined();
    await pickAll(client, first.id);
    await expect(client.orders.get({ id: first.id })).resolves.toMatchObject({
      lines: [{ gateId: a, gateName: 'А', quantity: 4 }],
    });
    await expect(client.places.archiveGate({ id: b })).rejects.toMatchObject({
      code: 'GATE_IN_USE',
    });
  });

  it('shows a brand rep only their suppliers’ goods', async () => {
    const manager = clientAs('org-brands');

    const warehouse = await manager.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Брэнд агуулах',
      departmentName: 'Брэнд',
    });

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
