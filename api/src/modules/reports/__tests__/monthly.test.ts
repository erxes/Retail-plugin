import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs, productIn, placeAt } from '#/test/member.ts';

const posted = async (
  client: Client,
  kind: 'receipt' | 'issue' | 'adjustment',
  day: string,
  quantity: number,
  productId: string,
) => {
  const draft = await client.stockDocuments.create({
    kind,
    branchId: 'warehouse',
    documentDate: new Date(`${day}T12:00:00Z`),
    lines: [{ productId, quantity, unitCost: 2000 }],
  });

  await client.stockDocuments.post({ id: draft.id });
};

describe('monthly report', () => {
  it('sums what left, came in and was lost in the month, by week and product', async () => {
    const client = clientAs('org-report');
    await placeAt(client, 'warehouse');
    const beer = await productIn(client, 'beer');
    const water = await productIn(client, 'water');

    await posted(client, 'receipt', '2026-10-01', 500, beer);
    await posted(client, 'receipt', '2026-10-01', 50, water);
    await posted(client, 'issue', '2026-10-20', 10, beer);
    await posted(client, 'issue', '2026-11-03', 40, beer);
    await posted(client, 'receipt', '2026-11-05', 10, beer);
    await posted(client, 'issue', '2026-11-25', 20, beer);
    await posted(client, 'issue', '2026-11-26', 5, water);
    await posted(client, 'adjustment', '2026-11-10', -3, beer);
    await posted(client, 'issue', '2026-12-01', 99, beer);

    const report = await client.reports.monthly({ month: '2026-11' });

    expect(report).toMatchObject({
      issued: { units: 65, pos: 0, deals: 0, manual: 65 },
      previousIssued: 10,
      received: { value: 20_000, receipts: 1 },
      shrinkage: 3,
      products: [
        { productId: beer, units: 60 },
        { productId: water, units: 5 },
      ],
    });
    expect(report.weeks).toHaveLength(12);
    expect(report.weeks.at(-1)).toEqual({ week: '2026-11-30', units: 0 });
    expect(report.weeks.at(-2)).toEqual({ week: '2026-11-23', units: 25 });
    expect(report.weeks.find((week) => week.week === '2026-11-02')?.units).toBe(40);

    await expect(
      clientAs('org-report-other').reports.monthly({ month: '2026-11' }),
    ).resolves.toMatchObject({
      issued: { units: 0 },
      products: [],
    });
  });

  it('leaves out visits and stores for who can see only stock, and refuses a bad month', async () => {
    const keeper = clientAs('org-report-keeper', [PERMISSIONS.stockView]);

    await expect(keeper.reports.monthly({ month: '2026-11' })).resolves.toMatchObject({
      visits: null,
      stores: null,
      zones: [],
    });
    await expect(keeper.reports.monthly({ month: '2026-13' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(
      clientAs('org-report-keeper', []).reports.monthly({ month: '2026-11' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
