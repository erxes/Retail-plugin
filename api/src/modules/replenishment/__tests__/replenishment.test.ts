import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs } from '#/test/member.ts';
import { settleDeal } from '#/modules/stock/deals.ts';

const stocked = async (client: Client, productId: string, branchId: string, quantity: number) => {
  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId,
    lines: [{ productId, quantity, unitCost: 2500 }],
  });

  await client.stockDocuments.post({ id: draft.id });
};

const rules = async (client: Client) =>
  (await client.stockLevels.list({})).items
    .map(
      (rule) =>
        `${rule.productId} ${rule.branchId} ${rule.onHand} ${rule.reserved} ${rule.available} ${rule.onOrder} ${rule.toOrder}`,
    )
    .toSorted();

const openDeal = async () => ({
  id: 'deal-1',
  number: 'D-1',
  name: 'Store 7',
  probability: '50',
  branchIds: ['warehouse'],
  createdBy: 'rep',
  lines: [{ productId: 'draft', quantity: 15, used: true, branchId: null }],
});

describe('reorder rules', () => {
  it('reorders up to the maximum what open orders and drafts leave short, once', async () => {
    const client = clientAs('org-reorder');

    await stocked(client, 'draft', 'warehouse', 30);
    await client.stockLevels.set({
      productId: 'draft',
      branchId: 'warehouse',
      minQuantity: 20,
      maxQuantity: 100,
      supplierId: 'brewery',
    });
    await client.stockLevels.set({
      productId: 'water',
      branchId: 'warehouse',
      minQuantity: 10,
      maxQuantity: 40,
    });

    await expect(rules(client)).resolves.toEqual([
      'draft warehouse 30 0 30 0 0',
      'water warehouse 0 0 0 0 40',
    ]);

    await settleDeal('org-reorder', 'deal-1', 'rep', openDeal);

    await expect(rules(client)).resolves.toEqual([
      'draft warehouse 30 15 15 0 85',
      'water warehouse 0 0 0 0 40',
    ]);
    await expect(
      client.stockLevels.list({
        filter: JSON.stringify({
          match: 'all',
          rules: [{ path: 'subject.belowMin', op: 'eq', value: true }],
        }),
      }),
    ).resolves.toMatchObject({ items: [{ productId: 'draft' }, { productId: 'water' }] });

    const placed = await client.stockLevels.reorder({});

    expect(placed.orders).toHaveLength(1);
    expect(placed.skipped).toHaveLength(1);

    const order = await client.purchaseOrders.get({ id: placed.orders[0]?.id ?? '' });

    expect(order).toMatchObject({
      status: 'draft',
      supplierId: 'brewery',
      branchId: 'warehouse',
      lines: [{ productId: 'draft', quantity: 85, unitCost: 2500 }],
    });
    await expect(rules(client)).resolves.toEqual([
      'draft warehouse 30 15 15 85 0',
      'water warehouse 0 0 0 0 40',
    ]);
    await expect(client.stockLevels.reorder({})).resolves.toMatchObject({ orders: [] });
  });

  it('keeps one rule per product and branch, and refuses a maximum under the minimum', async () => {
    const client = clientAs('org-reorder-rules');
    const rule = { productId: 'cola', branchId: 'shop', minQuantity: 5, maxQuantity: 10 };

    const first = await client.stockLevels.set(rule);
    const second = await client.stockLevels.set({ ...rule, maxQuantity: 12 });

    expect(second).toMatchObject({ id: first.id, maxQuantity: 12 });
    await expect(client.stockLevels.set({ ...rule, maxQuantity: 2 })).rejects.toMatchObject({
      status: 400,
    });

    await client.stockLevels.remove({ id: first.id });
    await expect(rules(client)).resolves.toEqual([]);
  });

  it('keeps organisations apart and checks the permissions', async () => {
    await clientAs('org-reorder-own').stockLevels.set({
      productId: 'cola',
      branchId: 'shop',
      minQuantity: 1,
      maxQuantity: 2,
    });

    await expect(rules(clientAs('org-reorder-else'))).resolves.toEqual([]);

    const viewer = clientAs('org-reorder-own', [PERMISSIONS.stockView]);

    await expect(rules(viewer)).resolves.toHaveLength(1);
    await expect(
      viewer.stockLevels.set({ productId: 'x', branchId: 'shop', minQuantity: 0, maxQuantity: 0 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(viewer.stockLevels.reorder({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('dashboard', () => {
  it('sums the stock, what to reorder, what is held and what is expiring', async () => {
    const client = clientAs('org-dashboard');
    const soon = new Date(Date.now() + 5 * 86_400_000);

    await stocked(client, 'draft', 'warehouse', 30);

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'warehouse',
      lines: [
        { productId: 'juice', quantity: 4, unitCost: 1000, lotNumber: 'J1', expiresAt: soon },
      ],
    });

    await client.stockDocuments.post({ id: draft.id });
    await client.stockLevels.set({
      productId: 'draft',
      branchId: 'warehouse',
      minQuantity: 20,
      maxQuantity: 50,
    });
    await settleDeal('org-dashboard', 'deal-1', 'rep', openDeal);
    await stocked(client, 'cola', 'shop', 10);

    const all = await client.dashboard.overview({});

    expect(all).toMatchObject({
      stock: { value: 104_000, units: 44, inStock: 3, belowZero: 0 },
      branches: [
        { branchId: 'warehouse', value: 79_000, units: 34 },
        { branchId: 'shop', value: 25_000, units: 10 },
      ],
      reorder: {
        count: 1,
        rules: [{ productId: 'draft', available: 15, minQuantity: 20, toOrder: 35 }],
      },
      held: { quantity: 15, orders: 1 },
      lots: { expired: 0, soon: 1, lots: [{ productId: 'juice', lotNumber: 'J1', quantity: 4 }] },
      purchases: { drafts: 0, awaited: 0, overdue: 0, value: 0, orders: [] },
    });
    expect(all.products[0]).toMatchObject({ productId: 'draft', quantity: 30, value: 75_000 });
    expect(all.days.at(-1)).toMatchObject({ in: 44, out: 0 });
    expect(all.documents).toHaveLength(3);

    await expect(client.dashboard.overview({ branchId: 'shop' })).resolves.toMatchObject({
      stock: { value: 25_000, units: 10, inStock: 1 },
      reorder: { count: 0 },
      held: { quantity: 0, orders: 0 },
      lots: { soon: 0, lots: [] },
    });
    await expect(client.dashboard.summary({})).resolves.toEqual({
      toReorder: 1,
      belowZero: 0,
      expiring: 1,
      heldOrders: 1,
      awaited: 0,
      openVisits: 0,
      pendingStores: 0,
    });

    const viewer = clientAs('org-dashboard', [PERMISSIONS.stockView]);

    await expect(viewer.dashboard.overview({})).resolves.toMatchObject({
      purchases: null,
      visits: null,
    });
    await expect(viewer.dashboard.summary({})).resolves.toMatchObject({
      awaited: null,
      openVisits: null,
    });
  });
});
