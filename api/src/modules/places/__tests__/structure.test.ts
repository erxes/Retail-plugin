import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { clientAs, productIn } from '#/test/member.ts';
import { connectTill, serveApp } from '#/test/till.ts';

const fake = fakeCore();

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

/** A warehouse of two gates and one put away, and the hall it supplies, which has tills. */
const setUp = async (orgId: string) => {
  const client = clientAs(orgId);

  const warehouse = await client.places.open({
    kind: 'warehouse',
    aimag: 'khovsgol',
    address: '9-р баг',
    name: 'Агуулах',
    departmentName: 'Бөөний',
    keeperId: 'keeper-general',
    gates: [{ name: 'Ундаа', keeperId: 'keeper-drinks' }, { name: 'Хөргүүр' }, { name: 'Хуучин' }],
  });

  const hall = await client.places.open({
    kind: 'store',
    aimag: 'khovsgol',
    address: 'Төв зах',
    name: 'Заал',
    departmentName: 'Жижиглэн',
    withPos: true,
    sourceBranchId: warehouse.branchId,
  });

  const [drinks = '', cold = '', old = ''] = warehouse.gates.map((gate) => gate.id);

  await client.places.archiveGate({ id: old });

  return { client, warehouse, hall, drinks, cold };
};

describe('the places page’s read', () => {
  it('has a warehouse’s gates and general list, who picks each and how many products', async () => {
    const { client, warehouse, drinks, cold } = await setUp('org-structure');
    const milk = await productIn(client, 'milk');

    await productIn(client, 'flour');
    await productIn(client, 'rice');
    await client.productPlaces.set({
      warehouseBranchId: warehouse.branchId,
      gateId: cold,
      productIds: [milk],
    });

    const { warehouses } = await client.places.structure();

    expect(warehouses).toEqual([
      {
        branchId: warehouse.branchId,
        name: 'Агуулах',
        code: null,
        aimag: 'khovsgol',
        address: '9-р баг',
        sourceBranchId: null,
        keeperId: 'keeper-general',
        gates: [
          { id: drinks, name: 'Ундаа', keeperId: 'keeper-drinks', products: 0 },
          { id: cold, name: 'Хөргүүр', keeperId: null, products: 1 },
        ],
        general: 2,
        tills: null,
      },
    ]);
  });

  it('has a store’s supplier and the tills it has connected now', async () => {
    const { client, warehouse, hall } = await setUp('org-structure-tills');
    const store = async () => (await client.places.structure()).stores;

    await expect(store()).resolves.toMatchObject([
      { branchId: hall.branchId, name: 'Заал', sourceBranchId: warehouse.branchId, tills: 0 },
    ]);

    const [pos] = (await client.pos.list({})).items;

    if (!pos) throw new Error('the hall opened with its POS');

    await connectTill(base, client, pos.id);
    await expect(store()).resolves.toMatchObject([{ tills: 1 }]);

    const [till] = (await client.posDevices.list({ posId: pos.id })).items;

    await client.posDevices.disconnect({ id: till?.id ?? '' });
    await expect(store()).resolves.toMatchObject([{ tills: 0 }]);
  });

  it('keeps to the places the member works at', async () => {
    const { hall } = await setUp('org-structure-reach');

    fake.restrict('hall-manager', [hall.branchId]);
    await expect(
      clientAs('org-structure-reach', undefined, 'hall-manager').places.structure(),
    ).resolves.toMatchObject({ warehouses: [], stores: [{ name: 'Заал' }] });
  });
});
