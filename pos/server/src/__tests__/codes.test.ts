import { describe, expect, it, vi } from 'vite-plus/test';
import { countNow, GOLOMT, LATTE, partsOf, shop, TEA } from './coverHelpers.ts';
import { coreInvoices, devices, pushed } from './retailApi.ts';
import { codes } from './retailCodes.ts';
import { startSuite } from './suite.ts';
import { pushAll, till } from './till.ts';

startSuite();

/** A tenth off an order of 5,000₮ or more, and a voucher worth 5,000₮. */
const TENTH = {
  id: 'coupon-1',
  code: 'TENTH',
  kind: 'percent' as const,
  value: 10,
  minTotal: 500_000,
};

const GIFT = { id: 'voucher-1', code: 'GIFT', amount: 500_000 };

const known = () => {
  codes.known.set('TENTH', { coupon: TENTH, voucher: null });
  codes.known.set('GIFT', { coupon: null, voucher: GIFT });
};

/** A latte (8,500₮) and a tea (4,000₮), saved and not paid. */
const BOTH = [
  { productId: 'p1', quantity: 1 },
  { productId: 'p2', quantity: 1 },
];

const setUp = async (pos: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => {
  const api = await till(pos, rest);

  known();

  return { api, order: await api.orders.save({ items: BOTH }) };
};

const voucherPaid = (amount: number) => ({
  type: 'giftVoucher',
  amount,
  info: { voucherId: GIFT.id, code: GIFT.code, value: GIFT.amount },
});

const NO_INTERNET = 'Купон, ваучерт интернэт хэрэгтэй: холболтоо шалгаад дахин оролдоно уу';

/** What retail holds, once what the till had to tell it is told. */
const heldSoon = (held: [string, string][]) =>
  vi.waitFor(() => expect([...codes.held]).toEqual(held));

describe('a coupon at the till', () => {
  it('comes off the lines by what each costs, after the cashier’s own discount', async () => {
    const { api } = await setUp({
      permissionConfig: { cashiers: { directDiscount: true, directDiscountLimit: 10 } },
    });

    const order = await api.orders.save({ items: BOTH, directDiscount: 10 });
    const less = await api.orders.useCode({ id: order.id, code: ' tenth ' });

    expect(codes.asked).toMatchObject([{ code: 'tenth', subtotal: 1_125_000, customerId: null }]);
    expect(less).toMatchObject({
      totalAmount: 1_012_500,
      coupon: TENTH,
      items: [
        { discount: 85_000 + 76_500, couponDiscount: 76_500, discountPercent: 19 },
        { discount: 40_000 + 36_000, couponDiscount: 36_000, discountPercent: 19 },
      ],
    });
    await expect(api.orders.detail({ id: order.id })).resolves.toEqual(less);
  });

  it('stays while its cart changes, and takes nothing off below its least', async () => {
    const { api, order } = await setUp();

    await api.orders.useCode({ id: order.id, code: 'TENTH' });

    const cart = { id: order.id, items: [{ productId: 'p1', quantity: 2 }] };

    await expect(api.orders.preview(cart)).resolves.toMatchObject({ total: 2 * LATTE * 0.9 });
    await expect(api.orders.save(cart)).resolves.toMatchObject({ totalAmount: 2 * LATTE * 0.9 });

    const small = await api.orders.save({
      id: order.id,
      items: [{ productId: 'p2', quantity: 1 }],
    });

    expect(small).toMatchObject({ totalAmount: TEA, coupon: TENTH, items: [{ discount: 0 }] });
  });

  it('goes when the cashier takes it off, and another order may have it', async () => {
    const { api, order } = await setUp();
    const other = await api.orders.save({ items: BOTH });

    await api.orders.useCode({ id: order.id, code: 'TENTH' });
    await expect(api.orders.useCode({ id: order.id, code: 'TENTH' })).rejects.toMatchObject({
      message: 'Энэ купон захиалгад байна',
    });
    await expect(api.orders.useCode({ id: other.id, code: 'TENTH' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(api.orders.dropCoupon({ id: order.id })).resolves.toMatchObject({
      totalAmount: LATTE + TEA,
      coupon: null,
      items: [{ discount: 0 }, { discount: 0 }],
    });
    await heldSoon([]);
    await expect(api.orders.useCode({ id: other.id, code: 'TENTH' })).resolves.toMatchObject({
      coupon: TENTH,
    });
  });

  it('leaves what is paid already while that is no more than the new total', async () => {
    const { api, order } = await setUp();

    await api.orders.useCode({ id: order.id, code: 'GIFT' });
    await api.orders.addPayment({ id: order.id, cashAmount: 100_000 });
    await expect(api.orders.useCode({ id: order.id, code: 'TENTH' })).resolves.toMatchObject({
      totalAmount: 1_125_000,
      cashAmount: 100_000,
      paidAmounts: [voucherPaid(500_000)],
    });
    await expect(api.orders.dropCoupon({ id: order.id })).resolves.toMatchObject({
      totalAmount: LATTE + TEA,
      cashAmount: 100_000,
    });
    // More than the coupon leaves to pay: it is typed again, and the voucher is free.
    await api.orders.addPayment({ id: order.id, cashAmount: 600_000 });
    await expect(api.orders.useCode({ id: order.id, code: 'TENTH' })).resolves.toMatchObject({
      cashAmount: 0,
      paidAmounts: [],
    });
    await heldSoon([[TENTH.id, order.id]]);
  });

  it('goes no lower than what was paid online', async () => {
    const QPAY = { id: 'gw', key: 'qpay', name: 'QPay', integrationName: 'QPay', pays: 'bank-qr' };
    const { api, order } = await setUp({}, { paymentGateways: [QPAY] });

    const { id } = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: LATTE + TEA,
    });

    const invoice = coreInvoices.get(id);

    if (invoice) coreInvoices.set(id, { ...invoice, status: 'paid', paidAmount: LATTE + TEA });

    await api.invoices.check({ id });
    await expect(api.orders.useCode({ id: order.id, code: 'TENTH' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await heldSoon([]);
  });
});

describe('a gift voucher at the till', () => {
  it('pays what the order has left, up to its worth, in the cash-up and on the order in erxes', async () => {
    const { cashier: api } = await shop([GOLOMT]);

    known();

    const order = await api.orders.save({ items: BOTH });

    await api.orders.useCode({ id: order.id, code: 'TENTH' });
    await expect(api.orders.useCode({ id: order.id, code: 'gift' })).resolves.toMatchObject({
      paidAmounts: [voucherPaid(500_000)],
      cashAmount: 0,
    });
    await api.orders.addPayment({
      id: order.id,
      paidAmounts: [{ type: GOLOMT.type, amount: 625_000 }],
    });
    await api.orders.settle({ id: order.id });

    expect(partsOf(await countNow(api))).toMatchObject({
      giftVoucher: [500_000, 500_000],
      [GOLOMT.type]: [625_000, 625_000],
    });

    await pushAll();

    expect(pushed.orders).toMatchObject([
      {
        totalAmount: 1_125_000,
        couponId: TENTH.id,
        couponDiscount: 125_000,
        voucherId: GIFT.id,
        voucherAmount: 500_000,
        paidAmounts: [{ type: GOLOMT.type, amount: 625_000 }],
        lines: [{ discount: 0 }, { discount: 0 }],
      },
    ]);
  });

  it('pays no more than is left, once, and goes with the payments the cashier takes off', async () => {
    const { api } = await setUp();
    const tea = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await expect(api.orders.useCode({ id: tea.id, code: 'GIFT' })).resolves.toMatchObject({
      paidAmounts: [voucherPaid(TEA)],
    });
    await expect(api.orders.useCode({ id: tea.id, code: 'GIFT' })).rejects.toMatchObject({
      message: 'Энэ ваучер захиалгад байна',
    });
    await expect(api.orders.clearPayments({ id: tea.id })).resolves.toMatchObject({
      paidAmounts: [],
    });
    await heldSoon([]);

    // Paid in full there is nothing for it to pay: it is let go again.
    await api.orders.addPayment({ id: tea.id, cashAmount: TEA });
    await expect(api.orders.useCode({ id: tea.id, code: 'GIFT' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await heldSoon([]);
  });

  it('goes with the other payments when the cart comes to another total', async () => {
    const { api, order } = await setUp();

    await api.orders.useCode({ id: order.id, code: 'GIFT' });
    await expect(api.orders.save({ id: order.id, items: BOTH })).resolves.toMatchObject({
      paidAmounts: [voucherPaid(500_000)],
    });
    await expect(
      api.orders.save({ id: order.id, items: [{ productId: 'p1', quantity: 1 }] }),
    ).resolves.toMatchObject({ paidAmounts: [] });
    await heldSoon([]);
  });

  it('is given back on the voucher, never as cash', async () => {
    const { cashier: api, admin } = await shop();

    known();

    const order = await api.orders.save({ items: BOTH });

    await api.orders.useCode({ id: order.id, code: 'GIFT' });
    await api.orders.addPayment({ id: order.id, cashAmount: 750_000 });
    await api.orders.settle({ id: order.id });

    await expect(
      admin.orders.return({ id: order.id, cashAmount: 1_250_000 }),
    ).rejects.toMatchObject({ message: 'Ваучераар төлсөн дүн ваучертаа буцна: мөнгөөр өгөхгүй' });
    await expect(
      admin.orders.return({
        id: order.id,
        cashAmount: 750_000,
        paidAmounts: [{ type: 'giftVoucher', amount: 500_000 }],
      }),
    ).resolves.toMatchObject({ status: 'return' });
  });
});

describe('a code without the internet', () => {
  it('is not used, and leaves the order to be deleted', async () => {
    const { api, order } = await setUp();

    codes.line = 'cut';

    await expect(api.orders.useCode({ id: order.id, code: 'GIFT' })).rejects.toMatchObject({
      message: NO_INTERNET,
    });
    await expect(api.orders.detail({ id: order.id })).resolves.toMatchObject({ paidAmounts: [] });
    codes.line = 'up';
    await expect(api.orders.cancel({ id: order.id })).resolves.toEqual({ id: order.id });
  });

  it('comes off, and is free once its order comes or is deleted with the internet back', async () => {
    const { api, order } = await setUp();

    await api.orders.useCode({ id: order.id, code: 'GIFT' });
    codes.line = 'cut';
    await expect(api.orders.clearPayments({ id: order.id })).resolves.toMatchObject({
      paidAmounts: [],
    });
    await expect(api.orders.cancel({ id: order.id })).rejects.toMatchObject({
      message:
        'Энэ захиалгын купон, ваучерыг чөлөөлөхөд интернэт хэрэгтэй: холболтоо шалгаад дахин оролдоно уу',
    });
    expect([...codes.held]).toEqual([[GIFT.id, order.id]]);
    codes.line = 'up';
    await api.orders.cancel({ id: order.id });
    expect([...codes.held]).toEqual([]);
  });

  it('is let go though the answer that held it was lost', async () => {
    const { api, order } = await setUp();

    codes.line = 'lost';
    await expect(api.orders.useCode({ id: order.id, code: 'GIFT' })).rejects.toMatchObject({
      message: NO_INTERNET,
    });
    expect([...codes.held]).toEqual([[GIFT.id, order.id]]);
    codes.line = 'up';

    // Another code on the same order, or the order deleted: the voucher is free either way.
    await api.orders.useCode({ id: order.id, code: 'TENTH' });
    expect([...codes.held]).toEqual([[TENTH.id, order.id]]);
    await api.orders.cancel({ id: order.id });
    expect([...codes.held]).toEqual([]);
  });

  it('refused, holds nothing: the order is deleted offline', async () => {
    const { api, order } = await setUp();

    await expect(api.orders.useCode({ id: order.id, code: 'NOPE' })).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'The stand-in has no such code to give',
    });
    codes.line = 'cut';
    await expect(api.orders.cancel({ id: order.id })).resolves.toEqual({ id: order.id });
  });

  it('is the office’s to free once the device is disconnected', async () => {
    const { api, order } = await setUp();

    await api.orders.useCode({ id: order.id, code: 'GIFT' });
    devices.tokens.clear();
    await expect(api.orders.cancel({ id: order.id })).resolves.toEqual({ id: order.id });
  });
});
