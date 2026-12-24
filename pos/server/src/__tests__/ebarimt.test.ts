import { afterAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { BILL_DATE, nobodyAt, posApi, resetPosApi, startPosApi, TAXPAYER } from './posApi.ts';
import { ACME, pushed } from './retailApi.ts';
import { codes } from './retailCodes.ts';
import { config } from './retailConfig.ts';
import { startSuite } from './suite.ts';
import { pushAll, till } from './till.ts';

startSuite();

const shop = await startPosApi();

const ebarimt = { ...TAXPAYER, posApiUrl: shop.url };

/** The latte (p1) carries city tax; the tea doesn't. */
const products = () =>
  config().products.map((product) => ({ ...product, cityTax: product.id === 'p1' }));

/** A till whose POS issues receipts at the stand-in PosAPI, or at another address. */
const issuing = (pos: Record<string, unknown> = {}, posApiUrl = shop.url) =>
  till(
    { issueEbarimt: true, ...pos },
    { ebarimt: { ...ebarimt, posApiUrl }, products: products() },
  );

/** A latte and a tea paid in cash, then settled as `settle` asks. */
const sell = async (
  api: Awaited<ReturnType<typeof till>>,
  settle: Partial<Parameters<typeof api.orders.settle>[0]> = {},
) => {
  const order = await api.orders.save({
    items: [
      { productId: 'p1', quantity: 1 },
      { productId: 'p2', quantity: 1 },
    ],
  });

  await api.orders.addPayment({ id: order.id, cashAmount: 1_250_000 });

  return api.orders.settle({ id: order.id, ...settle });
};

beforeEach(resetPosApi);

afterAll(shop.close);

describe('eBarimt receipts the hub issues', () => {
  it('issues a person’s receipt at PosAPI, taxed by the config and each product’s city tax', async () => {
    const api = await issuing();
    const order = await sell(api, { consumerNo: '12345678' });

    expect(posApi.puts).toMatchObject([
      {
        type: 'B2C_RECEIPT',
        consumerNo: '12345678',
        merchantTin: '12345678901',
        totalAmount: 12_500,
        totalVAT: 1129.41,
        totalCityTax: 76.58,
        payments: [{ code: 'CASH', paidAmount: 12_500 }],
      },
    ]);
    expect(
      posApi.puts[0]?.receipts.map(({ taxType, totalAmount }) => [taxType, totalAmount]),
    ).toEqual([['VAT_ABLE', 12_500]]);

    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toMatchObject([
      {
        kind: 'put',
        status: 'success',
        ebarimtId: 'ebarimt-1',
        billId: 'bill-1',
        billDate: BILL_DATE,
        lottery: 'AB 12345678',
        qrData: 'qr-1',
        totalAmount: 1_250_000,
        totalVat: 112_941,
        totalCityTax: 7658,
      },
    ]);
  });

  it('taxes what a coupon leaves, and names a gift voucher’s share as cash', async () => {
    const api = await issuing();
    const half = { id: 'c1', code: 'HALF', kind: 'percent' as const, value: 50, minTotal: 0 };

    codes.known.set('HALF', { coupon: half, voucher: null });
    codes.known.set('GIFT', { coupon: null, voucher: { id: 'v1', code: 'GIFT', amount: 50_000 } });

    const { id } = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.useCode({ id, code: 'HALF' });
    await api.orders.useCode({ id, code: 'GIFT' });
    await api.orders.addPayment({ id, paidAmounts: [{ type: 'card', amount: 150_000 }] });
    await api.orders.settle({ id });

    expect(posApi.puts).toMatchObject([
      {
        totalAmount: 2000,
        payments: [
          { code: 'PAYMENT_CARD', paidAmount: 1500 },
          { code: 'CASH', paidAmount: 500 },
        ],
      },
    ]);
  });

  it('bills a company by the tax number the tax office has for its register', async () => {
    const api = await issuing();
    const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

    await api.orders.addPayment({ id: order.id, paidAmounts: [{ type: 'card', amount: 400_000 }] });
    await api.orders.settle({ id: order.id, billType: 'company', registerNumber: ACME.regNo });

    expect(posApi.puts).toMatchObject([
      {
        type: 'B2B_RECEIPT',
        customerTin: ACME.tin,
        payments: [{ code: 'PAYMENT_CARD', paidAmount: 4000 }],
      },
    ]);
    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toMatchObject([
      { type: 'B2B_RECEIPT', customerTin: ACME.tin, customerName: ACME.name, status: 'success' },
    ]);
  });

  it('keeps the sale paid while PosAPI isn’t running, and sends it again on demand', async () => {
    const api = await issuing({}, await nobodyAt());
    const order = await sell(api);
    const [failed] = await api.receipts.ofOrder({ orderId: order.id });

    expect(order.paidAt).toBeInstanceOf(Date);
    expect(failed).toMatchObject({
      status: 'failed',
      billId: null,
      error: 'PosAPI-тай холбогдож чадсангүй: ажиллаж байгаа эсэхийг шалгаад дахин илгээнэ үү',
    });

    await issuing();

    await expect(api.receipts.retry({ id: failed?.id ?? '' })).resolves.toMatchObject({
      status: 'success',
      billId: 'bill-1',
      error: null,
    });
    await expect(api.receipts.retry({ id: failed?.id ?? '' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('keeps what PosAPI refused, with why', async () => {
    const api = await issuing();

    posApi.control.refuse = true;

    const order = await sell(api);

    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toMatchObject([
      { status: 'failed', error: 'Merchant not registered' },
    ]);
  });

  it('pushes the receipts with the order, and gives them back at PosAPI when it is returned', async () => {
    const api = await issuing({ adminIds: ['cashier-1'] });
    const order = await sell(api);

    await pushAll();

    expect(pushed.orders).toMatchObject([
      {
        id: order.id,
        receipts: [{ kind: 'put', status: 'success', billId: 'bill-1', ebarimtId: 'ebarimt-1' }],
      },
    ]);

    await api.orders.return({ id: order.id, cashAmount: 1_250_000 });

    expect(posApi.returns).toEqual([{ id: 'bill-1', date: BILL_DATE }]);

    const [issued, giveBack] = await api.receipts.ofOrder({ orderId: order.id });

    expect(issued?.inactiveAt).toBeInstanceOf(Date);
    expect(giveBack).toMatchObject({ kind: 'return', status: 'success', returnOfId: issued?.id });

    pushed.orders = [];
    await pushAll();

    expect(pushed.orders).toMatchObject([
      {
        status: 'return',
        receipts: [
          { id: issued?.id, kind: 'put' },
          { id: giveBack?.id, kind: 'return', status: 'success', returnOfId: issued?.id },
        ],
      },
    ]);
  });

  it('returns nothing at PosAPI for a receipt it never issued', async () => {
    const api = await issuing({ adminIds: ['cashier-1'] });

    posApi.control.refuse = true;

    const order = await sell(api);

    posApi.control.refuse = false;
    await api.orders.return({ id: order.id, cashAmount: 1_250_000 });

    expect(posApi.returns).toEqual([]);

    const [dropped, ...returns] = await api.receipts.ofOrder({ orderId: order.id });

    expect(returns).toEqual([]);
    expect(dropped?.inactiveAt).toBeInstanceOf(Date);
    await expect(api.receipts.retry({ id: dropped?.id ?? '' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('keeps a product gone from the catalog on the receipt, as the order names it', async () => {
    const api = await issuing({}, await nobodyAt());
    const order = await sell(api);
    const [failed] = await api.receipts.ofOrder({ orderId: order.id });

    // The tea is archived in erxes before its receipt goes.
    await till(
      { issueEbarimt: true },
      { ebarimt, products: products().filter((product) => product.id !== 'p2') },
    );

    await expect(api.receipts.retry({ id: failed?.id ?? '' })).resolves.toMatchObject({
      status: 'success',
      totalAmount: 1_250_000,
    });
    expect(posApi.puts[0]?.receipts[0]?.items).toMatchObject([
      { name: 'p1 - Latte', totalAmount: 8500 },
      { name: 'p2 - Tea', qty: 1, totalAmount: 4000 },
    ]);
  });

  it('issues none for a POS that doesn’t, and says so in the push', async () => {
    const api = await till({}, { ebarimt, products: products() });
    const order = await sell(api);

    await pushAll();

    expect(posApi.puts).toEqual([]);
    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toEqual([]);
    expect(pushed.orders).toMatchObject([{ id: order.id, receipts: [] }]);
  });
});
