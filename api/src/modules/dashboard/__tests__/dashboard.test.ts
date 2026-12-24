import { describe, expect, it } from 'vite-plus/test';
import { dayIn } from '#/days.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, companyIn, productIn, placeAt } from '#/test/member.ts';

const HOUR_MS = 3_600_000;

const ULAANBAATAR = 'Asia/Ulaanbaatar';

const startOfTomorrow = () =>
  Date.parse(`${dayIn(new Date(), ULAANBAATAR)}T00:00:00+08:00`) + 24 * HOUR_MS;

describe('dashboard', () => {
  it('counts today’s visits by the member’s day, and what waits for a look', async () => {
    const client = clientAs('org-dashboard-summary');
    await placeAt(client, 'shop');
    const store = await companyIn(client, 'Номин 1');

    const plan = (at: number) =>
      client.visits.create({ storeId: store, assignedTo: 'user-rep', plannedAt: new Date(at) });

    const tonight = await plan(startOfTomorrow() - HOUR_MS / 2);

    await plan(startOfTomorrow() + HOUR_MS / 2);
    await plan(startOfTomorrow() - 25 * HOUR_MS);
    await client.visits.checkIn({ id: tonight.id });
    await client.b2bStores.create({ companyId: store });

    await expect(client.dashboard.summary({ timeZone: ULAANBAATAR })).resolves.toMatchObject({
      openVisits: 1,
      pendingStores: 1,
      belowZero: 0,
      heldOrders: 0,
    });

    const overview = await client.dashboard.overview({ timeZone: ULAANBAATAR });

    expect(overview.visits).toEqual({ planned: 0, inProgress: 1, done: 0 });
    expect(overview.days).toHaveLength(14);
    expect(overview.days.at(-1)?.day).toBe(dayIn(new Date(), ULAANBAATAR));
  });

  it('takes every time zone a browser names', async () => {
    const client = clientAs('org-dashboard-zones');
    await placeAt(client, 'shop');

    for (const timeZone of ['Asia/Kolkata', 'Europe/Kyiv', 'Etc/UTC', 'UTC']) {
      await expect(client.dashboard.summary({ timeZone })).resolves.toMatchObject({
        openVisits: 0,
      });
    }

    for (const timeZone of ['Mars/Olympus', '+08:00']) {
      await expect(client.dashboard.summary({ timeZone })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    }
  });

  it('sums stock in and out, and shows only what the member may see', async () => {
    const client = clientAs('org-dashboard-stock');
    await placeAt(client, 'shop');
    const product = await productIn(client, 'COLA');

    const receipt = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: product, quantity: 10, unitCost: 1500 }],
    });

    await client.stockDocuments.post({ id: receipt.id });

    const issue = await client.stockDocuments.create({
      kind: 'issue',
      branchId: 'shop',
      lines: [{ productId: product, quantity: 4 }],
    });

    await client.stockDocuments.post({ id: issue.id });

    const overview = await client.dashboard.overview({});

    expect(overview.stock).toEqual({ units: 6, inStock: 1, belowZero: 0 });
    expect(overview.days.at(-1)).toMatchObject({ in: 10, out: 4 });
    expect(overview.products).toEqual([{ productId: product, quantity: 6 }]);

    const keeper = clientAs('org-dashboard-stock', [PERMISSIONS.stockView]);

    await expect(keeper.dashboard.overview({})).resolves.toMatchObject({
      visits: null,
      sales: null,
    });
    await expect(keeper.dashboard.summary({})).resolves.toMatchObject({
      openVisits: null,
      pendingStores: null,
      overdueCompanies: null,
      openReturns: null,
      receiptsLeft: null,
    });
    await expect(
      clientAs('org-dashboard-stock', [PERMISSIONS.visitView]).dashboard.overview({}),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
