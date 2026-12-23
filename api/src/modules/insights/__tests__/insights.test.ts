import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs, productIn, placeAt } from '#/test/member.ts';

const DAY_MS = 86_400_000;

const receive = async (client: Client, productId: string, lotNumber: string, inDays: number) => {
  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId: 'shop',
    lines: [
      {
        productId,
        quantity: 10,
        unitCost: 1000,
        lotNumber,
        expiresAt: new Date(Date.now() + inDays * DAY_MS),
      },
    ],
  });

  await client.stockDocuments.post({ id: draft.id });
};

const kinds = async (client: Client) => (await client.insights.list({})).map(({ kind }) => kind);

describe('insights', () => {
  it('puts an insight away for the member until it gets worse', async () => {
    const client = clientAs('org-insights');
    await placeAt(client, 'shop');
    const milk = await productIn(client, 'MILK');

    await receive(client, milk, 'L-1', 3);

    const [lots] = await client.insights.list({});

    expect(lots).toMatchObject({
      kind: 'expiring_lots',
      severity: 'warning',
      count: 1,
      productId: milk,
    });

    await client.insights.dismiss({ key: lots?.key ?? '' });

    await expect(kinds(client)).resolves.toEqual([]);

    await receive(client, milk, 'L-2', 5);

    await expect(client.insights.list({})).resolves.toMatchObject([
      { kind: 'expiring_lots', count: 2 },
    ]);
    await expect(kinds(clientAs('org-insights-other'))).resolves.toEqual([]);
  });

  it('charts paid sales and warns before a selling product runs out', async () => {
    const client = clientAs('org-insights-sales');
    await placeAt(client, 'shop');
    const cola = await productIn(client, 'COLA', 2500_00);

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: cola, quantity: 20, unitCost: 1500 }],
    });

    await client.stockDocuments.post({ id: draft.id });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: cola, quantity: 14 }],
      payment: { cashAmount: 14 * 2500_00 },
    });

    expect(sale).toMatchObject({ status: 'delivered', total: 14 * 2500_00 });

    const charts = await client.insights.analytics({ timeZone: 'Asia/Ulaanbaatar' });

    expect(charts.days.at(-1)).toMatchObject({ amount: 14 * 2500_00, orders: 1 });
    expect(charts.products).toEqual([
      { productId: cola, amount: 14 * 2500_00, units: 14, abc: 'A' },
    ]);
    expect(charts.coverage).toEqual([
      { branchId: 'shop', productId: cola, onHand: 6, perDay: 1, days: 6 },
    ]);

    await expect(client.insights.list({ timeZone: 'Asia/Ulaanbaatar' })).resolves.toMatchObject([
      { kind: 'runout', severity: 'warning', value: 6, count: 6, productId: cola },
    ]);

    const overview = await client.dashboard.overview({ timeZone: 'Asia/Ulaanbaatar' });

    expect(overview.sales?.days.at(-1)).toMatchObject({ amount: 14 * 2500_00, orders: 1 });
    expect(overview.sales?.branches).toEqual([
      { branchId: 'shop', amount: 14 * 2500_00, orders: 1 },
    ]);

    await client.products.setStatus({ id: cola, status: 'archived' });

    await expect(kinds(client)).resolves.toEqual([]);
  });

  it('needs stock to list and orders to chart sales', async () => {
    const seller = clientAs('org-insights-perm', [PERMISSIONS.orderView]);

    await expect(seller.insights.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(seller.insights.analytics({})).resolves.toMatchObject({
      coverage: [],
      products: [],
    });
    expect((await seller.insights.analytics({ timeZone: 'Asia/Ulaanbaatar' })).days).toHaveLength(
      28,
    );
  });
});
