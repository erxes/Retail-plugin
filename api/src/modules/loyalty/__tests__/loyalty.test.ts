import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { clientAs, productIn, placeAt } from '#/test/member.ts';

const DAY_MS = 86_400_000;

const sale = (
  productId: string,
  quantity: number,
  extra: { couponCode?: string; customerId?: string; pointsSpent?: number } = {},
) => ({ kind: 'pos' as const, branchId: 'shop', lines: [{ productId, quantity }], ...extra });

describe('coupons', () => {
  it('takes a percent or an amount off, only in its window and above its minimum', async () => {
    const client = clientAs('org-coupons-rules');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);

    await expect(
      client.coupons.create({ code: 'BIG', kind: 'percent', value: 101 }),
    ).rejects.toMatchObject({ status: 400 });

    const tenth = await client.coupons.create({
      code: 'tenth',
      kind: 'percent',
      value: 15,
      minTotal: 3000,
    });

    expect(tenth).toMatchObject({ code: 'TENTH', used: 0, status: 'active' });
    await expect(
      client.coupons.create({ code: 'Tenth', kind: 'amount', value: 1 }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });

    await expect(
      client.orders.create(sale(water, 2, { couponCode: 'tenth' })),
    ).rejects.toMatchObject({ code: 'COUPON_REFUSED' });

    const draft = await client.orders.create(sale(water, 3, { couponCode: ' tenth ' }));

    expect(draft).toMatchObject({ subtotal: 3000, couponDiscount: 450, total: 2550 });

    await client.coupons.create({ code: 'HUGE', kind: 'amount', value: 5000 });
    await expect(
      client.orders.create(sale(water, 1, { couponCode: 'HUGE' })),
    ).resolves.toMatchObject({ couponDiscount: 1000, total: 0 });

    await client.coupons.create({
      code: 'LATER',
      kind: 'amount',
      value: 100,
      startsAt: new Date(Date.now() + DAY_MS),
    });
    await client.coupons.create({
      code: 'GONE',
      kind: 'amount',
      value: 100,
      endsAt: new Date(Date.now() - 1000),
    });

    for (const couponCode of ['LATER', 'GONE', 'NOPE'])
      await expect(client.orders.create(sale(water, 1, { couponCode }))).rejects.toMatchObject({
        code: 'COUPON_REFUSED',
      });

    await client.coupons.setStatus({ id: tenth.id, status: 'archived' });
    await expect(
      client.orders.checkout({
        ...sale(water, 3, { couponCode: 'TENTH' }),
        payment: { cashAmount: 2550 },
      }),
    ).rejects.toMatchObject({ code: 'COUPON_REFUSED' });
  });

  it('counts uses by orders that hold it, up to its limit', async () => {
    const client = clientAs('org-coupons-limit');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);

    const once = await client.coupons.create({
      code: 'ONCE',
      kind: 'amount',
      value: 100,
      usageLimit: 1,
    });

    const ring = () =>
      client.orders.checkout({
        ...sale(water, 1, { couponCode: 'ONCE' }),
        payment: { cashAmount: 900 },
      });

    await client.orders.create(sale(water, 1, { couponCode: 'ONCE' }));
    await expect(client.coupons.get({ id: once.id })).resolves.toMatchObject({ used: 0 });

    const first = await ring();

    await expect(client.coupons.get({ id: once.id })).resolves.toMatchObject({ used: 1 });
    await expect(ring()).rejects.toMatchObject({
      code: 'COUPON_REFUSED',
      message: 'The coupon is used up',
    });
    await expect(
      client.orders.create(sale(water, 1, { couponCode: 'ONCE' })),
    ).rejects.toMatchObject({ code: 'COUPON_REFUSED' });

    await expect(client.coupons.remove({ id: once.id })).rejects.toMatchObject({ code: 'IN_USE' });

    await client.orders.return({ id: first.id });
    await expect(client.coupons.get({ id: once.id })).resolves.toMatchObject({ used: 0 });
    await expect(ring()).resolves.toMatchObject({ status: 'delivered' });
  });

  it('changes a coupon, keeping its code unique', async () => {
    const client = clientAs('org-coupons-edit');
    await placeAt(client, 'shop');
    const one = await client.coupons.create({ code: 'ONE', kind: 'amount', value: 100 });

    await client.coupons.create({ code: 'TWO', kind: 'amount', value: 100 });

    await expect(
      client.coupons.update({ id: one.id, code: 'two', kind: 'amount', value: 100 }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });
    await expect(
      client.coupons.update({
        id: one.id,
        code: 'ONE',
        kind: 'amount',
        value: 100,
        startsAt: new Date(DAY_MS * 2),
        endsAt: new Date(DAY_MS),
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.coupons.update({ id: one.id, code: 'ONE', kind: 'percent', value: 20 }),
    ).resolves.toMatchObject({ kind: 'percent', value: 20 });
    await expect(client.coupons.list({ search: 'on' })).resolves.toMatchObject({
      data: [{ id: one.id }],
      totalCount: 1,
    });
    await expect(client.coupons.remove({ id: one.id })).resolves.toEqual({ id: one.id });
    await expect(clientAs('org-coupons-other').coupons.list({})).resolves.toMatchObject({
      totalCount: 0,
    });
  });
});

describe('gift vouchers', () => {
  it('pays part or all of an order once, for its customer, before it expires', async () => {
    const client = clientAs('org-vouchers');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);
    const { id: bold } = await client.customers.create({ firstName: 'Болд' });
    const { id: saraa } = await client.customers.create({ firstName: 'Сараа' });

    const made = await client.vouchers.create({ amount: 5000 });

    expect(made.code).toMatch(/^[0-9A-F]{10}$/);
    await expect(
      client.vouchers.create({ code: made.code.toLowerCase(), amount: 100 }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });

    const bolds = await client.vouchers.create({
      code: 'bold-gift',
      amount: 2000,
      customerId: bold,
    });

    expect(bolds.code).toBe('BOLD-GIFT');

    const pay = (customerId: string, payment: { voucherCode: string; cashAmount: number }) =>
      client.orders.checkout({ ...sale(water, 3, { customerId }), payment });

    await expect(pay(saraa, { voucherCode: 'BOLD-GIFT', cashAmount: 1000 })).rejects.toMatchObject({
      code: 'VOUCHER_REFUSED',
    });

    const paid = await pay(bold, { voucherCode: 'bold-gift', cashAmount: 1000 });

    expect(paid).toMatchObject({ voucherAmount: 2000, cashAmount: 1000, voucherId: bolds.id });
    await expect(client.vouchers.get({ id: bolds.id })).resolves.toMatchObject({
      orderId: paid.id,
    });
    await expect(pay(saraa, { voucherCode: 'BOLD-GIFT', cashAmount: 1000 })).rejects.toMatchObject({
      code: 'VOUCHER_REFUSED',
    });
    await expect(client.vouchers.setStatus({ id: bolds.id, status: 'void' })).rejects.toMatchObject(
      { code: 'SPENT' },
    );

    const big = await pay(saraa, { voucherCode: made.code, cashAmount: 0 });

    expect(big).toMatchObject({ voucherAmount: 3000, total: 3000, cashAmount: 0 });

    const old = await client.vouchers.create({
      code: 'OLD',
      amount: 1000,
      expiresAt: new Date(Date.now() - 1000),
    });

    const voided = await client.vouchers.create({ code: 'VOID', amount: 1000 });

    await client.vouchers.setStatus({ id: voided.id, status: 'void' });

    for (const voucherCode of [old.code, 'VOID', 'NOPE', made.code])
      await expect(
        client.orders.checkout({
          ...sale(water, 1),
          payment: { voucherCode, cashAmount: 0 },
        }),
      ).rejects.toMatchObject({ code: 'VOUCHER_REFUSED' });

    await expect(client.vouchers.list({ search: 'gift' })).resolves.toMatchObject({
      data: [{ id: bolds.id }],
      totalCount: 1,
    });
  });
});

describe('points', () => {
  it('earns on paid orders, spends what the customer has and adjusts by hand', async () => {
    const client = clientAs('org-points');
    await placeAt(client, 'shop');
    const water = await productIn(client, 'WATER', 1000);
    const { id: customerId } = await client.customers.create({ firstName: 'Дорж' });

    await expect(
      client.orders.create(sale(water, 1, { customerId, pointsSpent: 1 })),
    ).rejects.toMatchObject({ code: 'POINTS_REFUSED' });

    await client.settings.set({ spendPerPoint: 100, pointValue: 5 });
    await expect(client.points.rules({})).resolves.toEqual({ spendPerPoint: 100, pointValue: 5 });

    await client.orders.checkout({
      ...sale(water, 2, { customerId }),
      payment: { cashAmount: 2000 },
    });
    await expect(client.points.balance({ customerId })).resolves.toEqual({
      balance: 20,
      pointValue: 5,
    });

    await expect(
      client.orders.checkout({
        ...sale(water, 1, { customerId, pointsSpent: 21 }),
        payment: { cashAmount: 895 },
      }),
    ).rejects.toMatchObject({ code: 'POINTS_REFUSED' });

    const spending = await client.orders.create(sale(water, 1, { customerId, pointsSpent: 20 }));

    expect(spending).toMatchObject({ pointsDiscount: 100, total: 900 });
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 20 });

    const rep = await client.orders.checkout({
      ...sale(water, 1, { customerId, pointsSpent: 20 }),
      payment: { cashAmount: 900 },
    });

    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 9 });

    await expect(
      client.points.adjust({ customerId, points: -10, note: 'Too many' }),
    ).rejects.toMatchObject({ code: 'POINTS_REFUSED' });
    await expect(
      client.points.adjust({ customerId, points: 11, note: 'Birthday' }),
    ).resolves.toEqual({ balance: 20 });

    await expect(client.points.members({})).resolves.toMatchObject({
      data: [{ customerId, balance: 20, earned: 40, spent: 20 }],
      totalCount: 1,
    });
    await expect(client.points.moves({ customerId })).resolves.toMatchObject({ totalCount: 4 });

    await client.orders.return({ id: rep.id });
    await expect(client.points.balance({ customerId })).resolves.toMatchObject({ balance: 31 });
  });

  it('checks permissions and keeps organisations apart', async () => {
    const owner = clientAs('org-points-access');
    await placeAt(owner, 'shop');
    const { id: customerId } = await owner.customers.create({ firstName: 'Оюун' });
    const cashier = clientAs('org-points-access', [PERMISSIONS.orderView]);

    await owner.points.adjust({ customerId, points: 5, note: 'Welcome' });

    await expect(cashier.points.balance({ customerId })).resolves.toMatchObject({ balance: 5 });
    await expect(
      cashier.points.adjust({ customerId, points: 5, note: 'Self' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(cashier.coupons.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(cashier.vouchers.create({ amount: 100 })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const stranger = clientAs('org-points-stranger');
    await placeAt(stranger, 'shop');

    await expect(stranger.points.balance({ customerId })).resolves.toMatchObject({ balance: 0 });
    await expect(
      stranger.points.adjust({ customerId, points: 5, note: 'Steal' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(stranger.points.members({})).resolves.toMatchObject({ totalCount: 0 });
  });
});
