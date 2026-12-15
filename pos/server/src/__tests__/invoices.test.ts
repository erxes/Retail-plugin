import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vite-plus/test';
import { db, sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { answer, coreInvoices, startRetailApi } from './retailApi.ts';
import { till } from './till.ts';

const server = startRetailApi();

const QPAY = {
  id: 'gw-qpay',
  key: 'qpay',
  name: 'QPay shop',
  integrationName: 'QPay',
  pays: 'bank-qr',
};

/** A till whose POS takes QPay, with a tea (400_000) order waiting to be paid. */
const setUp = async () => {
  const api = await till({}, { paymentGateways: [QPAY] });
  const order = await api.orders.save({ items: [{ productId: 'p2', quantity: 1 }] });

  return { api, order };
};

/** The payer paying the invoice at QPay, as core records it. */
const pay = (id: string) => {
  const invoice = coreInvoices.get(id);

  if (invoice) coreInvoices.set(id, { ...invoice, status: 'paid', paidAmount: invoice.amount });
};

beforeAll(async () => {
  await runMigrations();
});

beforeEach(async () => {
  answer.status = 200;
  coreInvoices.clear();
  await db.delete(poses);
});

afterAll(() => {
  server.close();
  sqlite.close();
});

describe('online payments at the till', () => {
  it('shows the invoice’s QR, and puts what the payer paid on the order', async () => {
    const { api, order } = await setUp();

    const invoice = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: 400_000,
    });

    expect(invoice).toMatchObject({ status: 'pending', amount: 400_000, gatewayId: QPAY.id });
    expect(invoice.payment).toMatchObject({
      qrText: `qr:${invoice.id}`,
      links: [{ name: 'Khan bank' }],
    });

    await expect(api.invoices.check({ id: invoice.id })).resolves.toMatchObject({
      status: 'pending',
    });

    pay(invoice.id);

    await expect(api.invoices.check({ id: invoice.id })).resolves.toMatchObject({ status: 'paid' });
    // Asked again, the payment goes on the order once.
    await api.invoices.check({ id: invoice.id });

    const paid = await api.orders.detail({ id: order.id });

    expect(paid.paidAmounts).toEqual([
      { type: 'qpay', amount: 400_000, info: { invoiceId: invoice.id, gatewayId: QPAY.id } },
    ]);
    await expect(api.orders.settle({ id: order.id })).resolves.toMatchObject({
      paidAmounts: [{ type: 'qpay' }],
    });
  });

  it('cancels the invoice the cashier backed out of', async () => {
    const { api, order } = await setUp();

    const invoice = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: 400_000,
    });

    await expect(api.invoices.cancel({ id: invoice.id })).resolves.toMatchObject({
      status: 'cancelled',
    });

    expect(coreInvoices.get(invoice.id)?.status).toBe('cancelled');
    await expect(api.invoices.ofOrder({ orderId: order.id })).resolves.toMatchObject([
      { id: invoice.id, status: 'cancelled' },
    ]);
  });

  it('cancels the waiting invoice once the order is paid another way', async () => {
    const { api, order } = await setUp();

    const invoice = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: 100_000,
    });

    await api.orders.addPayment({ id: order.id, cashAmount: 400_000 });
    await api.orders.settle({ id: order.id });

    expect(coreInvoices.get(invoice.id)?.status).toBe('cancelled');
  });

  it('asks for no more than the order has left, through the POS’s own gateways only', async () => {
    const { api, order } = await setUp();

    await api.invoices.create({ orderId: order.id, gatewayId: QPAY.id, amount: 300_000 });

    await expect(
      api.invoices.create({ orderId: order.id, gatewayId: QPAY.id, amount: 200_000 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      api.invoices.create({ orderId: order.id, gatewayId: 'gw-other', amount: 100_000 }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
