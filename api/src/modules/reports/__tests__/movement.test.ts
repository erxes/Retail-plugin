import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs, productIn } from '#/test/member.ts';

const ZONE = 'Asia/Ulaanbaatar';

const posted = async (client: Client, input: Parameters<Client['stockDocuments']['create']>[0]) => {
  const draft = await client.stockDocuments.create(input);

  return client.stockDocuments.post({ id: draft.id });
};

describe('movement report', () => {
  it('splits a period in the time zone and adds up from opening to closing', async () => {
    const client = clientAs('org-movement');
    const beer = await productIn(client, 'beer', 5000);

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      documentDate: new Date('2026-10-31T15:30:00Z'),
      lines: [{ productId: beer, quantity: 100, unitCost: 2000 }],
    });
    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      documentDate: new Date('2026-11-30T15:00:00Z'),
      lines: [{ productId: beer, quantity: 50, unitCost: 2000 }],
    });
    await posted(client, {
      kind: 'transfer',
      branchId: 'shop',
      toBranchId: 'kiosk',
      documentDate: new Date('2026-11-10T03:00:00Z'),
      lines: [{ productId: beer, quantity: 10 }],
    });
    await posted(client, {
      kind: 'issue',
      branchId: 'shop',
      documentDate: new Date('2026-11-11T03:00:00Z'),
      lines: [{ productId: beer, quantity: 5 }],
    });
    await posted(client, {
      kind: 'adjustment',
      branchId: 'shop',
      documentDate: new Date('2026-11-12T03:00:00Z'),
      lines: [{ productId: beer, quantity: -2 }],
    });
    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      documentDate: new Date('2026-11-30T16:30:00Z'),
      lines: [{ productId: beer, quantity: 999, unitCost: 1 }],
    });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: beer, quantity: 3 }],
      payment: { cashAmount: 15_000 },
    });

    await client.orders.return({ id: sale.id });

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date());

    const [november] = await client.reports.movement({
      from: '2026-11-01',
      to: '2026-11-30',
      branchId: 'shop',
      timeZone: ZONE,
    });

    expect(november).toMatchObject({
      productId: beer,
      openingUnits: 100,
      openingValue: 200_000,
      received: 50,
      receivedValue: 100_000,
      transferred: -10,
      transferredValue: -20_000,
      otherOut: 5,
      outValue: 10_000,
      adjusted: -2,
      adjustedValue: -4000,
      closingUnits: 133,
    });

    const [row] = await client.reports.movement({ from: '2026-11-01', to: today, timeZone: ZONE });

    expect(row).toMatchObject({ openingUnits: 100, pos: 0, received: 1049, transferred: 0 });

    if (!row) throw new Error('no row');

    expect(row.openingUnits + row.received + row.transferred + row.adjusted).toBe(
      row.closingUnits + row.pos + row.orders + row.otherOut,
    );
    expect(
      row.openingValue + row.receivedValue + row.transferredValue + row.adjustedValue,
    ).toBeCloseTo(row.closingValue + row.outValue, 2);
  });

  it('refuses a period that ends before it starts, and members who cannot see stock', async () => {
    const client = clientAs('org-movement-checks');

    await expect(
      client.reports.movement({ from: '2026-11-02', to: '2026-11-01' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      clientAs('org-movement-checks', [PERMISSIONS.orderView]).reports.movement({
        from: '2026-11-01',
        to: '2026-11-30',
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe('monthly report in a time zone', () => {
  it('counts a move in the month it falls in where the member is', async () => {
    const client = clientAs('org-monthly-zone');

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      documentDate: new Date('2026-10-01T00:00:00Z'),
      lines: [{ productId: 'beer', quantity: 100, unitCost: 1000 }],
    });
    await posted(client, {
      kind: 'issue',
      branchId: 'shop',
      documentDate: new Date('2026-10-31T17:00:00Z'),
      lines: [{ productId: 'beer', quantity: 7 }],
    });

    await expect(
      client.reports.monthly({ month: '2026-11', timeZone: ZONE }),
    ).resolves.toMatchObject({ issued: { units: 7, value: 7000 }, previousIssued: 0 });
    await expect(client.reports.monthly({ month: '2026-11' })).resolves.toMatchObject({
      issued: { units: 0 },
      previousIssued: 7000,
    });
  });
});
