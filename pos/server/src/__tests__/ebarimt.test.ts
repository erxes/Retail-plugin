import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { pushOutbox } from '#/sync/push.ts';
import { BILL_DATE, posApi, resetPosApi, startPosApi } from './posApi.ts';
import { ACME, answer, config, pushed, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();
const shop = await startPosApi();

/** Core's eBarimt config the POS issues with: the shop's PosAPI, VAT and city tax. */
const TAXPAYER = {
  id: 'ebarimt-1',
  name: 'Main shop',
  posApiUrl: shop.url,
  companyName: 'Cafe LLC',
  merchantTin: '12345678901',
  posNo: '',
  districtCode: '0101',
  branchNo: '',
  vatPercent: 10,
  cityTaxPercent: 1,
  classificationCode: '1234567',
};

/** The latte (p1) carries city tax; the tea doesn't. */
const products = () =>
  config().products.map((product) => ({ ...product, cityTax: product.id === 'p1' }));

/** A till whose POS issues receipts at the stand-in PosAPI. */
const issuing = (pos: Record<string, unknown> = {}) =>
  till({ issueEbarimt: true, ...pos }, { ebarimt: TAXPAYER, products: products() });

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

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  answer.status = 200;
  pushed.orders = [];
  resetPosApi();
  await db.delete(poses);
});

afterAll(() => {
  server.close();
  shop.close();
  sqlite.close();
});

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

  it('keeps the sale paid while PosAPI is out of reach, and sends it again on demand', async () => {
    const api = await issuing();

    posApi.control.down = true;

    const order = await sell(api);
    const [failed] = await api.receipts.ofOrder({ orderId: order.id });

    expect(order.paidAt).toBeInstanceOf(Date);
    expect(failed).toMatchObject({ status: 'failed', billId: null });
    expect(failed?.error).toBeTruthy();

    posApi.control.down = false;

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

    await pushOutbox();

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
    await pushOutbox();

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

    posApi.control.down = true;

    const order = await sell(api);

    posApi.control.down = false;
    await api.orders.return({ id: order.id, cashAmount: 1_250_000 });

    expect(posApi.returns).toEqual([]);

    const [dropped] = await api.receipts.ofOrder({ orderId: order.id });

    expect(dropped?.inactiveAt).toBeInstanceOf(Date);
    await expect(api.receipts.retry({ id: dropped?.id ?? '' })).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('issues none for a POS that doesn’t, and says so in the push', async () => {
    const api = await till({}, { ebarimt: TAXPAYER, products: products() });
    const order = await sell(api);

    await pushOutbox();

    expect(posApi.puts).toEqual([]);
    await expect(api.receipts.ofOrder({ orderId: order.id })).resolves.toEqual([]);
    expect(pushed.orders).toMatchObject([{ id: order.id, receipts: [] }]);
  });
});
