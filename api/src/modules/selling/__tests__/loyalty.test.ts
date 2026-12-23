import { describe, expect, it } from 'vite-plus/test';
import { clientAs, productIn, placeAt } from '#/test/member.ts';

describe('order discounts and payments', () => {
  it('takes a coupon off the subtotal and stops it once its uses are spent', async () => {
    const client = clientAs('org-coupon');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);

    await client.coupons.create({ code: 'gem10', kind: 'percent', value: 10, usageLimit: 1 });

    const order = (couponCode: string) =>
      client.orders.create({
        kind: 'pos',
        branchId: 'store',
        couponCode,
        lines: [{ productId: cola, quantity: 3 }],
      });

    const sale = (couponCode: string) =>
      client.orders.checkout({
        kind: 'pos',
        branchId: 'store',
        couponCode,
        lines: [{ productId: cola, quantity: 3 }],
        payment: { cashAmount: 8100 },
      });

    expect(await order('GEM10')).toMatchObject({
      subtotal: 9000,
      couponDiscount: 900,
      total: 8100,
      vat: 736,
      couponCode: 'GEM10',
    });

    const first = await sale('gem10');

    await expect(sale('GEM10')).rejects.toMatchObject({ code: 'COUPON_REFUSED' });
    await expect(order('GEM10')).rejects.toMatchObject({ code: 'COUPON_REFUSED' });

    await client.orders.return({ id: first.id });
    await expect(sale('GEM10')).resolves.toMatchObject({ status: 'delivered', total: 8100 });
  });

  it('refuses a coupon below its minimum or out of its dates', async () => {
    const client = clientAs('org-coupon-limits');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);

    await client.coupons.create({ code: 'BIG', kind: 'amount', value: 1000, minTotal: 10000 });
    await client.coupons.create({
      code: 'LATER',
      kind: 'amount',
      value: 1000,
      startsAt: new Date(Date.now() + 86_400_000),
    });

    for (const couponCode of ['BIG', 'LATER', 'NOPE'])
      await expect(
        client.orders.create({
          kind: 'pos',
          branchId: 'store',
          couponCode,
          lines: [{ productId: cola, quantity: 1 }],
        }),
      ).rejects.toMatchObject({ code: 'COUPON_REFUSED' });
  });

  it('spends and earns points, and gives them back when the order is returned', async () => {
    const client = clientAs('org-points');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);
    const { id: customerId } = await client.customers.create({ firstName: 'Болд' });

    await client.settings.set({ spendPerPoint: 1000, pointValue: 10 });
    await client.points.adjust({ customerId, points: 100, note: 'Welcome' });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      customerId,
      pointsSpent: 50,
      lines: [{ productId: cola, quantity: 2 }],
      payment: { cashAmount: 5500 },
    });

    expect(sale).toMatchObject({ pointsDiscount: 500, total: 5500 });
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({
      balance: 100 - 50 + 5,
    });

    await expect(
      client.orders.checkout({
        kind: 'pos',
        branchId: 'store',
        customerId,
        pointsSpent: 60,
        lines: [{ productId: cola, quantity: 1 }],
        payment: { cashAmount: 2400 },
      }),
    ).rejects.toMatchObject({ code: 'POINTS_REFUSED' });

    await client.orders.return({ id: sale.id });
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 100 });
  });

  it('pays part with a gift voucher and gives the cash change', async () => {
    const client = clientAs('org-voucher');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);

    await client.vouchers.create({ code: 'GIFT', amount: 5000 });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 3 }],
      payment: { cashAmount: 9000, voucherCode: 'gift' },
    });

    expect(sale).toMatchObject({ total: 9000, voucherAmount: 5000, cashAmount: 4000 });

    await expect(
      client.orders.checkout({
        kind: 'pos',
        branchId: 'store',
        lines: [{ productId: cola, quantity: 1 }],
        payment: { cashAmount: 3000, voucherCode: 'GIFT' },
      }),
    ).rejects.toMatchObject({ code: 'VOUCHER_REFUSED' });
  });

  it('sells on credit only to a company', async () => {
    const client = clientAs('org-credit');
    await placeAt(client, 'store');
    const cola = await productIn(client, 'cola', 3000);

    await expect(
      client.orders.checkout({
        kind: 'pos',
        branchId: 'store',
        lines: [{ productId: cola, quantity: 1 }],
        payment: { creditAmount: 3000 },
      }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });
  });
});
