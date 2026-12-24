import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { clientAs, companyIn, placeAt } from '#/test/member.ts';
import { fakeNetwork, productsIn, puts, receiptsOf, runReceiptJob, soldOnce } from './posapi.ts';

describe('eBarimt receipts for paid orders', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('issues a receipt with VAT and city tax, card and cash', async () => {
    const client = clientAs('org-ebarimt-issue');
    await placeAt(client, 'store');
    const { beer, water } = await productsIn(client);
    const { sent } = fakeNetwork();

    await client.settings.set({ ebarimt: true });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [
        { productId: beer, quantity: 2 },
        { productId: water, quantity: 1 },
      ],
      payment: { cashAmount: 2300, cardAmount: 10000 },
    });

    const [receipt] = await receiptsOf(client, sale.id);

    expect(receipt).toMatchObject({
      kind: 'put',
      status: 'success',
      billId: 'BILL-1',
      buyerType: 'B2C_RECEIPT',
      totalAmount: 12300,
      totalVat: 1100,
      totalCityTax: 200,
    });
    expect(receipt?.coreReceiptId).toBeTypeOf('string');

    const [put] = puts(sent);

    expect(put).toMatchObject({
      totalAmount: 123,
      totalVAT: 11,
      totalCityTax: 2,
      type: 'B2C_RECEIPT',
      payments: [
        { code: 'PAYMENT_CARD', paidAmount: 100 },
        { code: 'CASH', paidAmount: 23 },
      ],
    });
    expect(put?.receipts[0]?.items).toMatchObject([
      {
        barCode: '4006381333931',
        barCodeType: 'GS1',
        qty: 2,
        unitPrice: 56,
        totalAmount: 112,
        totalVAT: 10,
        totalCityTax: 2,
      },
      { barCodeType: 'UNDEFINED', qty: 1, totalAmount: 11, totalVAT: 1, totalCityTax: 0 },
    ]);
  });

  it('issues nothing while eBarimt is off', async () => {
    const client = clientAs('org-ebarimt-off');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { sent } = fakeNetwork();
    const sale = await soldOnce(client, water, 1100);

    await expect(receiptsOf(client, sale.id)).resolves.toEqual([]);
    expect(puts(sent)).toEqual([]);
  });

  it('issues a company bill to the company’s TIN', async () => {
    const client = clientAs('org-ebarimt-b2b');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const companyId = await companyIn(client, 'Номин', '5317878');
    const { sent } = fakeNetwork();

    await client.settings.set({ ebarimt: true });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      companyId,
      billType: 'company',
      lines: [{ productId: water, quantity: 1 }],
      payment: { cashAmount: 1100 },
    });

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([
      {
        status: 'success',
        buyerType: 'B2B_RECEIPT',
        customerTin: '12345678901',
        customerName: 'Номин Холдинг',
      },
    ]);
    expect(puts(sent)).toMatchObject([{ type: 'B2B_RECEIPT', customerTin: '12345678901' }]);
  });

  it('keeps a refused receipt as failed and sends it again on resend', async () => {
    const client = clientAs('org-ebarimt-resend');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'refuses' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);
    const [failed] = await receiptsOf(client, sale.id);

    expect(failed).toMatchObject({ status: 'failed', error: 'Bad TIN', billId: null });

    state.posApi = 'up';

    await expect(client.receipts.resend({ id: failed?.id ?? '' })).resolves.toMatchObject({
      status: 'success',
      billId: 'BILL-1',
      error: null,
    });
    await expect(
      clientAs('org-ebarimt-other').receipts.resend({ id: failed?.id ?? '' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('sends one that never reached PosAPI again by itself', async () => {
    const orgId = 'org-ebarimt-down';
    const client = clientAs(orgId);
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'down' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);
    const [failed] = await receiptsOf(client, sale.id);

    expect(failed).toMatchObject({
      status: 'failed',
      error: 'PosAPI could not be reached: see that it is running',
    });
    // The job throws, for core to run it once more later.
    await expect(runReceiptJob(orgId, failed?.id ?? '')).rejects.toThrow('not settled');

    state.posApi = 'up';
    await runReceiptJob(orgId, failed?.id ?? '');

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([
      { status: 'success', billId: 'BILL-1' },
    ]);
  });

  it('leaves one PosAPI never answered for to a person: it may have been issued', async () => {
    const orgId = 'org-ebarimt-silent';
    const client = clientAs(orgId);
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'silent' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);
    const [unanswered] = await receiptsOf(client, sale.id);
    const id = unanswered?.id ?? '';

    expect(unanswered).toMatchObject({
      status: 'unanswered',
      billId: null,
      error: 'PosAPI never answered: the receipt may have been issued',
    });
    await expect(client.dashboard.summary({})).resolves.toMatchObject({ receiptsLeft: 1 });

    // A person's try that PosAPI refuses says nothing of the first.
    state.posApi = 'refuses';
    await runReceiptJob(orgId, id);
    await expect(client.receipts.resend({ id })).resolves.toMatchObject({
      status: 'unanswered',
      error: 'Bad TIN',
    });

    state.posApi = 'up';
    await runReceiptJob(orgId, id);
    expect(state.bills).toBe(1);

    await expect(client.receipts.resend({ id })).resolves.toMatchObject({
      status: 'success',
      billId: 'BILL-2',
      error: null,
    });
    await expect(client.dashboard.summary({})).resolves.toMatchObject({ receiptsLeft: 0 });
  });

  it('leaves one whose answer it could not keep to a person too', async () => {
    const orgId = 'org-ebarimt-garbled';
    const client = clientAs(orgId);
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'garbled' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);
    const [kept] = await receiptsOf(client, sale.id);

    expect(kept).toMatchObject({ status: 'unanswered', billId: null });

    state.posApi = 'up';
    await runReceiptJob(orgId, kept?.id ?? '');
    expect(state.bills).toBe(1);
  });

  it('says so of one on its way, which nobody else sends meanwhile', async () => {
    const orgId = 'org-ebarimt-held';
    const client = clientAs(orgId);
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { sent, state } = fakeNetwork();
    const { promise, resolve } = Promise.withResolvers<void>();

    await client.settings.set({ ebarimt: true });
    state.held = promise;

    const selling = soldOnce(client, water, 1100);

    await vi.waitFor(() => expect(puts(sent)).toHaveLength(1));

    // Were its process to stop now, this is how it would stay.
    const { data } = await client.receipts.list({});

    expect(data).toMatchObject([{ status: 'unanswered' }]);

    await runReceiptJob(orgId, data[0]?.id ?? '');
    await client.receipts.resend({ id: data[0]?.id ?? '' });
    resolve();

    const sale = await selling;

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([
      { status: 'success', billId: 'BILL-1' },
    ]);
    expect(puts(sent)).toHaveLength(1);
  });

  it('fails a receipt when the organisation has no eBarimt config', async () => {
    const client = clientAs('org-ebarimt-noconfig');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork();

    state.configs = [];
    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([
      { status: 'failed', error: 'No eBarimt config: add one in Settings › eBarimt' },
    ]);
  });

  it('searches receipts by number, matching % and _ as themselves', async () => {
    const client = clientAs('org-ebarimt-search');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);

    fakeNetwork();
    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);

    await expect(client.receipts.list({ search: sale.number })).resolves.toMatchObject({
      totalCount: 1,
    });

    for (const search of ['_', '%'])
      await expect(client.receipts.list({ search })).resolves.toMatchObject({ totalCount: 0 });
  });
});
