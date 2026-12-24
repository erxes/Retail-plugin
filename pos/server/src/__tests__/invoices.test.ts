import { describe, expect, it, vi } from 'vite-plus/test';
import { LATTE, TEA } from './coverHelpers.ts';
import { deferred } from './deferred.ts';
import { coreInvoices, devices, erxes } from './retailApi.ts';
import { slowDown } from './slowDevice.ts';
import { startSuite } from './suite.ts';
import { type hub, till } from './till.ts';

startSuite();

const QPAY = {
  id: 'gw-qpay',
  key: 'qpay',
  name: 'QPay shop',
  integrationName: 'QPay',
  pays: 'bank-qr',
};

/** A till whose POS takes QPay, with an order waiting to be paid: a tea (400_000), or a latte. */
const setUp = async (productId = 'p2') => {
  const api = await till({}, { paymentGateways: [QPAY] });
  const order = await api.orders.save({ items: [{ productId, quantity: 1 }] });

  return { api, order };
};

/** The payer paying the invoice at QPay, as core records it. */
const pay = (id: string) => {
  const invoice = coreInvoices.get(id);

  if (invoice) coreInvoices.set(id, { ...invoice, status: 'paid', paidAmount: invoice.amount });
};

/** A refusal in words that have these among them. */
const saying = (words: string): { code: string; message: unknown } => ({
  code: 'CONFLICT',
  message: expect.stringContaining(words),
});

/** The order with this much of it paid online, as the hub knows. */
const paidOnline = async (api: ReturnType<typeof hub>, orderId: string, amount: number) => {
  const { id } = await api.invoices.create({ orderId, gatewayId: QPAY.id, amount });

  pay(id);
  await api.invoices.check({ id });

  return { type: 'qpay', amount, info: { invoiceId: id, gatewayId: QPAY.id } };
};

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

describe('money a payer paid online', () => {
  it('lands beside what the cashier types at the same moment', async () => {
    const { api } = await setUp();

    slowDown();

    for (const after of [0, 4, 8, 12, 16]) {
      const { id } = await api.orders.save({ items: [{ productId: 'p1', quantity: 1 }] });

      const invoice = await api.invoices.create({
        orderId: id,
        gatewayId: QPAY.id,
        amount: 400_000,
      });

      pay(invoice.id);

      const landing = api.invoices.check({ id: invoice.id });

      await new Promise((done) => setTimeout(done, after));
      await Promise.all([landing, api.orders.addPayment({ id, cashAmount: 450_000 })]);

      expect(await api.orders.detail({ id })).toMatchObject({
        cashAmount: 450_000,
        paidAmounts: [{ type: 'qpay', amount: 400_000 }],
      });
    }
  });

  it('is not taken back by the cashier, who takes back only what they typed', async () => {
    const { api, order } = await setUp('p1');
    const online = await paidOnline(api, order.id, 400_000);

    await api.orders.addPayment({ id: order.id, cashAmount: 100_000 });

    expect(await api.orders.clearPayments({ id: order.id })).toMatchObject({
      cashAmount: 0,
      paidAmounts: [online],
    });
    await expect(api.orders.clearPayments({ id: order.id })).rejects.toMatchObject({
      code: 'CONFLICT',
      message:
        'Онлайнаар төлсөн төлбөрийг цуцлахгүй: захиалгыг дуусгаад, мөнгийг буцаах бол түүхээс буцаана уу',
    });
    await expect(api.orders.cancel({ id: order.id })).rejects.toMatchObject({
      code: 'CONFLICT',
      message:
        'Энэ захиалгыг онлайнаар төлсөн тул устгахгүй: төлбөрийг дуусгаад, мөнгийг буцаах бол түүхээс буцаана уу',
    });
    expect(await api.orders.detail({ id: order.id })).toMatchObject({ paidAmounts: [online] });
  });

  it('stays on an order whose cart changes, which is never priced below it', async () => {
    const { api, order } = await setUp('p1');
    const online = await paidOnline(api, order.id, LATTE);

    const cart = (...productIds: string[]) => ({
      id: order.id,
      items: productIds.map((productId) => ({ productId, quantity: 1 })),
    });

    expect(await api.orders.save(cart('p1', 'p2'))).toMatchObject({
      totalAmount: LATTE + TEA,
      paidAmounts: [online],
    });
    await expect(api.orders.save(cart('p2'))).rejects.toMatchObject({
      code: 'CONFLICT',
      message:
        'Захиалгын дүн онлайнаар төлсөн дүнгээс бага байж болохгүй: бараагаа нэмэх, эсвэл төлбөрийг дуусгаад түүхээс буцаана уу',
    });
    expect(await api.orders.detail({ id: order.id })).toMatchObject({
      totalAmount: LATTE + TEA,
      items: [{ productId: 'p1' }, { productId: 'p2' }],
    });
  });

  it('keeps an order its payer paid as the cashier deleted it', async () => {
    const { api, order } = await setUp();

    const invoice = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: TEA,
    });

    pay(invoice.id);

    await expect(api.orders.cancel({ id: order.id })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await api.orders.detail({ id: order.id })).toMatchObject({
      paidAmounts: [{ type: 'qpay', amount: TEA }],
    });
  });

  it('is asked about first when an order is deleted, or priced below its QR', async () => {
    const { api, order } = await setUp('p1');
    const ask = { orderId: order.id, gatewayId: QPAY.id, amount: LATTE };
    const invoice = await api.invoices.create(ask);
    const smaller = { id: order.id, items: [{ productId: 'p2', quantity: 1 }] };

    // Erxes can't be asked, so the bank may have the money.
    const tokens = [...devices.tokens];

    devices.tokens.clear();

    const unsure = {
      code: 'CONFLICT',
      message: expect.stringContaining('QR төлбөрийг') as unknown,
    };

    await expect(api.orders.save(smaller)).rejects.toMatchObject(unsure);
    await expect(api.orders.cancel({ id: order.id })).rejects.toMatchObject(unsure);

    for (const token of tokens) devices.tokens.add(token);

    // Asked, it cancels the QR: nobody can pay it now.
    await expect(api.orders.save(smaller)).resolves.toMatchObject({ totalAmount: TEA });
    expect(coreInvoices.get(invoice.id)?.status).toBe('cancelled');

    const next = await api.invoices.create({ ...ask, amount: TEA });

    await expect(api.orders.cancel({ id: order.id })).resolves.toEqual({ id: order.id });
    expect(coreInvoices.get(next.id)?.status).toBe('cancelled');
  });

  it('is told of when the cashier took the same money in cash, before the sale is closed', async () => {
    const { api, order } = await setUp();

    const invoice = await api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: TEA,
    });

    await api.orders.addPayment({ id: order.id, cashAmount: TEA });
    pay(invoice.id);

    await expect(api.orders.settle({ id: order.id })).rejects.toMatchObject(
      saying('онлайнаар бас төлсөн'),
    );

    // As the cashier is told: the cash comes off, and what is in the bank counts.
    expect(await api.orders.clearPayments({ id: order.id })).toMatchObject({
      cashAmount: 0,
      paidAmounts: [{ type: 'qpay', amount: TEA }],
    });
    await expect(api.orders.settle({ id: order.id })).resolves.toMatchObject({
      status: 'complete',
    });
  });

  it('is not asked for once the order was closed while its QR was made', async () => {
    const { api, order } = await setUp();

    const { promise, resolve } = deferred();

    await api.orders.addPayment({ id: order.id, cashAmount: TEA / 2 });
    erxes.invoiceHeld = promise;

    const asked = api.invoices.create({
      orderId: order.id,
      gatewayId: QPAY.id,
      amount: TEA / 2,
    });

    // The rest is typed while erxes makes the invoice.
    await vi.waitFor(() => expect(coreInvoices.size).toBe(1));
    await api.orders.addPayment({ id: order.id, cashAmount: TEA / 2 });
    await api.orders.settle({ id: order.id });
    resolve();

    await expect(asked).rejects.toMatchObject({ code: 'CONFLICT' });
    expect([...coreInvoices.values()]).toMatchObject([{ status: 'cancelled' }]);
  });
});
