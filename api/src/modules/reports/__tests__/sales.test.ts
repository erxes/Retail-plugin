import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { type Client, clientAs, productIn, placeAt } from '#/test/member.ts';

const stocked = async (client: Client, code: string, price: number) => {
  const productId = await productIn(client, code, price);

  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId: 'shop',
    lines: [{ productId, quantity: 100, unitCost: 10 }],
  });

  await client.stockDocuments.post({ id: draft.id });

  return productId;
};

describe('sales report', () => {
  it('sums paid sales by day, branch, cashier and product, less what came back', async () => {
    const client = clientAs('org-sales-report');
    await placeAt(client, 'shop');
    const water = await stocked(client, 'WATER', 1000);
    const juice = await stocked(client, 'JUICE', 3000);

    const order = await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [
        { productId: water, quantity: 3 },
        { productId: juice, quantity: 1 },
      ],
      payment: { cashAmount: 2000, cardAmount: 4000 },
    });

    await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: water, quantity: 1 }],
      payment: { cashAmount: 1000 },
    });

    const waterLine = order.lines.find((line) => line.productId === water);

    const asked = await client.returns.create({
      orderId: order.id,
      refundMethod: 'cash',
      lines: [{ orderLineId: waterLine?.id ?? '', quantity: 2, reason: 'unwanted', restock: true }],
    });

    await client.returns.approve({ id: asked.id });
    await client.returns.receive({ id: asked.id });

    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(new Date());
    const report = await client.reports.sales({ from: today, to: today });

    expect(report.totals).toMatchObject({
      count: 2,
      total: 7000,
      refunded: 2000,
      cashAmount: 3000,
      cardAmount: 4000,
    });
    expect(report.days).toMatchObject([{ day: today, count: 2, total: 7000 }]);
    expect(report.branches).toMatchObject([{ branchId: 'shop', total: 7000 }]);
    expect(report.cashiers).toMatchObject([{ createdBy: 'user-org-sales-report', count: 2 }]);
    expect(report.products).toEqual([
      { productId: juice, quantity: 1, amount: 3000 },
      { productId: water, quantity: 2, amount: 2000 },
    ]);

    await expect(
      client.reports.sales({ from: '2020-01-01', to: '2020-01-31' }),
    ).resolves.toMatchObject({ totals: { count: 0, total: 0 }, days: [], products: [] });
    await expect(
      clientAs('org-sales-report', [PERMISSIONS.stockView]).reports.sales({
        from: today,
        to: today,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      clientAs('org-sales-report-other').reports.sales({ from: today, to: today }),
    ).resolves.toMatchObject({ totals: { count: 0 } });
  });
});
