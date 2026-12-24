import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PushOrdersAnswer } from '#/modules/pos/client/contract.ts';
import { clientAs, productIn, stockIn } from '#/test/member.ts';
import { connectTill, serveApp } from '#/test/till.ts';
import { NOW, paidOrder, tillOf } from './shop.ts';

let base = '';
let close = () => {};

beforeAll(async () => {
  ({ base, close } = await serveApp());
});

afterAll(() => {
  close();
});

type Till = Awaited<ReturnType<typeof connectTill>>;

/** What a till asks with a code: an order of 9,000₮ with nothing on it yet, unless `change` says more. */
const use = (till: Till, code: string, change: Record<string, unknown> = {}) =>
  till.call('/codes', {
    orderId: 'till-1',
    code,
    subtotal: 900_000,
    customerId: null,
    couponId: null,
    voucherId: null,
    ...change,
  });

const NOTHING = { couponId: null, voucherId: null };

/** Why a till may not use a code, as its cashier reads it. */
const refusal = (message: string) => ({ status: 400, body: { message } });

/** A store with two tills on its one POS, and ten of a product at 3,000₮. */
const shopOf = async (orgId: string) => {
  const client = clientAs(orgId);
  const { store, pos, hub } = await tillOf(base, orgId, client);
  const milk = await productIn(client, 'milk', 300_000);

  await stockIn(client, store.branchId, [{ productId: milk, quantity: 10, unitCost: 200_000 }]);

  const other = await connectTill(base, client, pos.id, { deviceKey: 'device-2' });

  return { client, store, milk, till: hub, other };
};

const push = async (till: Till, order: Record<string, unknown>) =>
  (await till.parse(PushOrdersAnswer, '/orders', { orders: [order] })).orders[0];

const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000);

describe('a coupon at the till', () => {
  it('is held for its order: no other till or order has its last use', async () => {
    const { client, store, milk, till, other } = await shopOf('org-codes-coupon');

    const once = await client.coupons.create({
      code: 'once',
      kind: 'percent',
      value: 10,
      minTotal: 500_000,
      usageLimit: 1,
    });

    const answer = {
      status: 200,
      body: {
        coupon: { id: once.id, code: 'ONCE', kind: 'percent', value: 10, minTotal: 500_000 },
        voucher: null,
      },
    };

    await expect(use(till, ' Once ')).resolves.toEqual(answer);
    // Asked again, as its answer was lost, it is the same order's.
    await expect(use(till, 'ONCE')).resolves.toEqual(answer);
    await expect(use(other, 'ONCE', { orderId: 'till-2' })).resolves.toEqual(
      refusal('Энэ купоны ашиглах тоо дууссан байна'),
    );
    await expect(
      client.orders.create({
        kind: 'rep',
        branchId: store.branchId,
        couponCode: 'ONCE',
        lines: [{ productId: milk, quantity: 3 }],
      }),
    ).rejects.toMatchObject({ code: 'COUPON_REFUSED', message: 'The coupon is used up' });
    await expect(client.coupons.get({ id: once.id })).resolves.toMatchObject({ used: 1 });
    await expect(client.coupons.remove({ id: once.id })).rejects.toMatchObject({ code: 'IN_USE' });

    // The till is broken: the office archives the coupon and brings it back.
    await client.coupons.setStatus({ id: once.id, status: 'archived' });
    await expect(
      client.coupons.setStatus({ id: once.id, status: 'active' }),
    ).resolves.toMatchObject({ used: 0 });
    await expect(use(till, 'ONCE')).resolves.toEqual(answer);

    // Its cashier takes it off: anyone may have it.
    await expect(till.call('/codes/left', { orderId: 'till-1', ...NOTHING })).resolves.toEqual({
      status: 200,
      body: { ok: true },
    });
    await expect(client.coupons.get({ id: once.id })).resolves.toMatchObject({ used: 0 });
    await expect(use(other, 'ONCE', { orderId: 'till-2' })).resolves.toMatchObject({ status: 200 });
  });

  it('comes with its order though it has ended since, and gives back what the goods cost', async () => {
    const { client, milk, till } = await shopOf('org-codes-ended');

    const coupon = await client.coupons.create({ code: 'TENTH', kind: 'percent', value: 10 });

    await use(till, 'TENTH');
    await client.coupons.update({
      id: coupon.id,
      code: 'TENTH',
      kind: 'percent',
      value: 10,
      endsAt: daysFromNow(-1),
    });

    // 9,000₮ of milk, less the cashier's 900₮, less a tenth of what that leaves.
    const sold = {
      ...paidOrder('till-1', milk, 3),
      lines: [{ productId: milk, name: 'milk', quantity: 3, unitPrice: 300_000, discount: 90_000 }],
      couponId: coupon.id,
      couponDiscount: 81_000,
      totalAmount: 729_000,
      cashAmount: 729_000,
    };

    const saved = await push(till, sold);

    expect(saved?.error).toBeUndefined();

    const order = await client.orders.get({ id: saved?.id ?? '' });

    expect(order).toMatchObject({
      couponCode: 'TENTH',
      subtotal: 810_000,
      couponDiscount: 81_000,
      total: 729_000,
      lines: [{ discount: 90_000, amount: 810_000 }],
    });
    await expect(client.coupons.get({ id: coupon.id })).resolves.toMatchObject({ used: 1 });

    const orderLineId = order.lines[0]?.id ?? '';

    await expect(
      client.returns.create({
        orderId: order.id,
        refundMethod: 'cash',
        lines: [{ orderLineId, quantity: 1, reason: 'unwanted' }],
      }),
    ).resolves.toMatchObject({ amount: 243_000 });
  });
});

describe('a gift voucher at the till', () => {
  it('pays one order, whichever till is first, and pays again once that is given back', async () => {
    const { client, milk, till, other } = await shopOf('org-codes-voucher');
    const gift = await client.vouchers.create({ code: 'GIFT', amount: 1_000_000 });
    const second = await client.vouchers.create({ code: 'GIFT-2', amount: 500_000 });

    await expect(use(till, 'gift')).resolves.toEqual({
      status: 200,
      body: { coupon: null, voucher: { id: gift.id, code: 'GIFT', amount: 1_000_000 } },
    });
    await expect(use(other, 'GIFT', { orderId: 'till-2' })).resolves.toEqual(
      refusal('Энэ ваучерыг ашигласан байна'),
    );
    await expect(use(till, 'GIFT-2', { voucherId: gift.id })).resolves.toEqual(
      refusal('Нэг захиалгад нэг ваучер ашиглана'),
    );
    await expect(client.vouchers.get({ id: gift.id })).resolves.toMatchObject({
      heldBy: 'Мөрөн касс',
      orderId: null,
    });
    await expect(client.vouchers.get({ id: second.id })).resolves.toMatchObject({ heldBy: null });

    const sold = {
      ...paidOrder('till-1', milk, 4),
      cashAmount: 200_000,
      voucherId: gift.id,
      voucherAmount: 1_000_000,
    };

    const saved = await push(till, sold);

    await expect(client.orders.get({ id: saved?.id ?? '' })).resolves.toMatchObject({
      total: 1_200_000,
      cashAmount: 200_000,
      cardAmount: 0,
      voucherAmount: 1_000_000,
    });
    await expect(client.vouchers.get({ id: gift.id })).resolves.toMatchObject({
      heldBy: null,
      orderId: saved?.id,
    });

    await push(till, {
      ...sold,
      status: 'return',
      returnInfo: { cashAmount: 200_000, returnedAt: NOW },
    });
    await expect(use(other, 'GIFT', { orderId: 'till-2' })).resolves.toMatchObject({ status: 200 });
  });

  it('is free of a till that is gone once the office voids it, and its sale still comes', async () => {
    const { client, milk, till, other } = await shopOf('org-codes-void');
    const { id } = await client.vouchers.create({ code: 'GIFT', amount: 900_000 });

    await use(till, 'GIFT');
    await client.vouchers.setStatus({ id, status: 'void' });
    await expect(client.vouchers.get({ id })).resolves.toMatchObject({ heldBy: null });
    await expect(use(other, 'GIFT', { orderId: 'till-2' })).resolves.toEqual(
      refusal('Ийм купон, ваучер алга: кодоо шалгаад дахин оруулна уу'),
    );
    await client.vouchers.setStatus({ id, status: 'issued' });
    await expect(use(other, 'GIFT', { orderId: 'till-2' })).resolves.toMatchObject({ status: 200 });

    const saved = await push(till, {
      ...paidOrder('till-1', milk, 3),
      cashAmount: 0,
      voucherId: id,
      voucherAmount: 900_000,
    });

    expect(saved).toEqual({ clientId: 'till-1', id: saved?.id });
  });
});

describe('a code that may not be used', () => {
  it('says why in the cashier’s words', async () => {
    const { client, till } = await shopOf('org-codes-refused');
    const { id: bold } = await client.customers.create({ firstName: 'Болд' });
    const amount = { kind: 'amount' as const, value: 100_000 };

    await client.coupons.create({ ...amount, code: 'EARLY', startsAt: daysFromNow(1) });
    await client.coupons.create({ ...amount, code: 'OVER', endsAt: daysFromNow(-1) });
    await client.coupons.create({ ...amount, code: 'BIG', minTotal: 5_000_000 });

    const gone = await client.coupons.create({ ...amount, code: 'GONE' });

    await client.coupons.setStatus({ id: gone.id, status: 'archived' });
    await client.vouchers.create({ code: 'OLD', amount: 100_000, expiresAt: daysFromNow(-1) });
    await client.vouchers.create({ code: 'BOLDS', amount: 100_000, customerId: bold });

    const unknown = 'Ийм купон, ваучер алга: кодоо шалгаад дахин оруулна уу';

    for (const [code, why] of [
      ['EARLY', 'Энэ купон хараахан эхлээгүй байна'],
      ['OVER', 'Энэ купоны хугацаа дууссан байна'],
      ['BIG', 'Энэ купон 50,000₮-өөс дээш захиалгад үйлчилнэ'],
      ['OLD', 'Энэ ваучерын хугацаа дууссан байна'],
      [
        'BOLDS',
        'Энэ ваучер өөр хүний нэр дээр байна: захиалгад тэр хэрэглэгчийг сонгоод дахин оруулна уу',
      ],
      ['GONE', unknown],
      ['NOPE', unknown],
    ] as const)
      await expect(use(till, code)).resolves.toEqual(refusal(why));

    await expect(use(till, 'BOLDS', { customerId: bold })).resolves.toMatchObject({ status: 200 });
  });

  it('is another coupon than the order has, another organisation’s, or none a till may ask for', async () => {
    const { client, till } = await shopOf('org-codes-two');
    const { till: stranger } = await shopOf('org-codes-stranger');
    const one = await client.coupons.create({ code: 'ONE', kind: 'amount', value: 100 });

    await client.coupons.create({ code: 'TWO', kind: 'amount', value: 100 });
    await use(till, 'ONE');

    await expect(use(till, 'TWO', { couponId: one.id })).resolves.toEqual(
      refusal('Энэ захиалгад өөр купон байна: эхлээд түүнийг авна уу'),
    );
    // One whose answer was lost is on no order: it gives way.
    await expect(use(till, 'TWO')).resolves.toMatchObject({ status: 200 });
    await expect(client.coupons.get({ id: one.id })).resolves.toMatchObject({ used: 0 });
    await expect(use(stranger, 'ONE')).resolves.toMatchObject({ status: 400 });
  });

  it('is one code for both kinds: a coupon and a voucher never share one', async () => {
    const client = clientAs('org-codes-shared');
    const { id } = await client.coupons.create({ code: 'SAME', kind: 'amount', value: 100 });

    await expect(client.vouchers.create({ code: 'same', amount: 100 })).rejects.toMatchObject({
      code: 'CODE_TAKEN',
    });
    await client.vouchers.create({ code: 'GIFT', amount: 100 });
    await expect(
      client.coupons.create({ code: 'gift', kind: 'amount', value: 100 }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });
    await expect(
      client.coupons.update({ id, code: 'GIFT', kind: 'amount', value: 100 }),
    ).rejects.toMatchObject({ code: 'CODE_TAKEN' });
  });
});
