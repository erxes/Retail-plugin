import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { clientAs, companyIn, placeAt } from '#/test/member.ts';
import { fakeNetwork, productsIn, puts, receiptsOf, soldOnce } from './posapi.ts';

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
