import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { core } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { places, productPlaces } from '#/db/schema.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, clientAs, productIn, sorted } from '#/test/member.ts';

const fake = fakeCore();

describe('converting a warehouse’s old gates', () => {
  it('measures first, waits for open work, then moves products and stock once', async () => {
    const orgId = 'org-convert';
    const client = clientAs(orgId);

    const warehouse = await client.places.open({
      kind: 'warehouse',
      aimag: 'khovsgol',
      name: 'Хуучин агуулах',
      departmentName: 'Хуучин',
    });

    const water = await productIn(client, 'water', 200_000);
    const milk = await productIn(client, 'milk', 300_000);
    const drinks = fake.branch('Ундааны хаалга');
    const cold = fake.branch('Хөргүүр');
    const department = fake.department('Бөөний борлуулалт');

    // As an older release left it: gates as branches under the warehouse, stock at each, and the
    // warehouse kept in no department.
    await withOrg(orgId, async (tx) => {
      await tx
        .update(places)
        .set({ departmentId: null })
        .where(eq(places.branchId, warehouse.branchId));
      await tx.insert(places).values(
        [drinks, cold].map((branchId, position) => ({
          orgId,
          branchId,
          kind: 'gate' as const,
          parentBranchId: warehouse.branchId,
          keeperId: position === 0 ? 'keeper' : null,
          position,
          createdBy: 'old',
        })),
      );
      await tx.insert(productPlaces).values([
        {
          orgId,
          warehouseBranchId: warehouse.branchId,
          productId: water,
          gateBranchId: drinks,
          updatedBy: 'old',
        },
        {
          orgId,
          warehouseBranchId: warehouse.branchId,
          productId: milk,
          gateBranchId: cold,
          updatedBy: 'old',
        },
      ]);
    });

    await core.forOrg(orgId).stockMoves.replace({
      docType: 'receipt',
      docId: 'old-receipt',
      version: 1,
      lines: [
        { productId: water, branchId: drinks, count: 30 },
        { productId: milk, branchId: cold, count: 12, lotNumber: 'M-7', expiresOn: '2027-06-30' },
        { productId: water, branchId: warehouse.branchId, count: 5 },
      ],
    });

    await expect(client.places.get({ branchId: warehouse.branchId })).resolves.toMatchObject({
      gates: [],
      oldGates: 2,
    });

    const measured = await client.places.convertGates({
      warehouseBranchId: warehouse.branchId,
      departmentId: department,
    });

    expect(measured).toMatchObject({
      gates: [
        { branchId: drinks, name: 'Ундааны хаалга', keeperId: 'keeper', products: 1, units: 30 },
        { branchId: cold, name: 'Хөргүүр', keeperId: null, products: 1, units: 12 },
      ],
      unplacedUnits: 5,
      openOrders: 0,
      ready: true,
      documentIds: [],
    });

    const open = await client.orders.create({
      kind: 'pos',
      branchId: warehouse.branchId,
      lines: [{ productId: water, quantity: 1 }],
    });

    await expect(
      client.places.convertGates({
        warehouseBranchId: warehouse.branchId,
        departmentId: department,
        dryRun: false,
      }),
    ).rejects.toMatchObject({ code: 'NOT_READY', data: { openOrders: 1, ready: false } });
    await client.orders.remove({ id: open.id });

    const done = await client.places.convertGates({
      warehouseBranchId: warehouse.branchId,
      departmentId: department,
      dryRun: false,
    });

    expect(done.documentIds).toHaveLength(3);

    const converted = await client.places.get({ branchId: warehouse.branchId });

    expect(converted).toMatchObject({
      departmentId: department,
      oldGates: 0,
      gates: [
        { name: 'Ундааны хаалга', keeperId: 'keeper' },
        { name: 'Хөргүүр', keeperId: null },
      ],
    });
    await expect(balanceOf(client, water, warehouse.branchId)).resolves.toMatchObject({
      quantity: 35,
      departmentId: department,
    });
    await expect(client.stock.lots({ branchId: warehouse.branchId })).resolves.toMatchObject({
      items: [{ productId: milk, lotNumber: 'M-7', quantity: 12, departmentId: department }],
    });
    const { items } = await client.productPlaces.list({ warehouseBranchId: warehouse.branchId });

    expect(sorted(items.map((row) => [row.productId, row.gateId]))).toEqual(
      sorted([
        [water, converted.gates[0]?.id],
        [milk, converted.gates[1]?.id],
      ]),
    );
    // Core keeps the old branches; retail no longer counts them as places.
    await expect(client.places.list({})).resolves.toMatchObject({
      items: [{ branchId: warehouse.branchId }],
    });
  });
});
