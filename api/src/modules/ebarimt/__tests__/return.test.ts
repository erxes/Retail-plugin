import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { type Client, clientAs, placeAt } from '#/test/member.ts';
import { fakeNetwork, POSAPI, productsIn, puts, receiptsOf, soldOnce } from './posapi.ts';

const returned = async (client: Client, orderId: string, orderLineId: string, quantity: number) => {
  const asked = await client.returns.create({
    orderId,
    refundMethod: 'cash',
    lines: [{ orderLineId, quantity, reason: 'unwanted' }],
  });

  await client.returns.approve({ id: asked.id });
  await client.returns.receive({ id: asked.id });
};

describe('eBarimt receipts for returned goods', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns the receipt of an order taken back', async () => {
    const client = clientAs('org-ebarimt-return');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { sent } = fakeNetwork();

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);

    await client.orders.return({ id: sale.id });

    const [original, giveBack] = await receiptsOf(client, sale.id);

    expect(original).toMatchObject({ status: 'success', billId: 'BILL-1' });
    expect(original?.inactiveAt).toBeInstanceOf(Date);
    expect(giveBack).toMatchObject({
      kind: 'return',
      status: 'success',
      returnOfId: original?.id,
      billId: 'BILL-1',
      totalAmount: 1100,
    });
    expect(
      sent.filter((one) => one.url.startsWith(POSAPI) && one.method === 'DELETE'),
    ).toMatchObject([{ body: { id: 'BILL-1', date: '2026-12-14 10:00:00' } }]);
  });

  it('replaces the receipt with one for what the buyer keeps after a partial return', async () => {
    const client = clientAs('org-ebarimt-partial');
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
      payment: { cashAmount: 12300 },
    });

    await returned(client, sale.id, sale.lines[0]?.id ?? '', 1);

    const [original, replacement] = await receiptsOf(client, sale.id);

    expect(original).toMatchObject({ billId: 'BILL-1' });
    expect(original?.inactiveAt).toBeInstanceOf(Date);
    expect(replacement).toMatchObject({
      kind: 'put',
      status: 'success',
      billId: 'BILL-2',
      replacesId: original?.id,
      totalAmount: 6700,
      inactiveAt: null,
    });
    expect(puts(sent)[1]).toMatchObject({
      inactiveId: 'BILL-1',
      totalAmount: 67,
      receipts: [
        {
          items: [
            { qty: 1, totalAmount: 56 },
            { qty: 1, totalAmount: 11 },
          ],
        },
      ],
    });
  });

  it('sends what is left of a weighed line to the gram', async () => {
    const client = clientAs('org-ebarimt-weighed');
    await placeAt(client, 'store');
    const cheese = await client.products.create({ code: 'cheese', name: 'Бяслаг', price: 10000 });
    const { sent } = fakeNetwork();

    await client.settings.set({ ebarimt: true });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cheese.id, quantity: 1.1 }],
      payment: { cashAmount: 11000 },
    });

    await returned(client, sale.id, sale.lines[0]?.id ?? '', 0.3);

    expect(puts(sent)[1]?.receipts[0]?.items).toMatchObject([
      { qty: 0.8, totalAmount: 80, totalBonus: 0 },
    ]);
  });

  it('leaves a receipt PosAPI never answered for to a person to take back', async () => {
    const client = clientAs('org-ebarimt-silent-return');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { sent, state } = fakeNetwork({ posApi: 'silent' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);

    state.posApi = 'up';
    await client.orders.return({ id: sale.id });

    const [original, giveBack] = await receiptsOf(client, sale.id);

    const byHand = {
      kind: 'return',
      status: 'failed',
      error:
        'The receipt may have been issued, but Retail never got its number: look it up in eBarimt and take it back there',
    };

    expect(original).toMatchObject({ status: 'unanswered', billId: null });
    expect(original?.inactiveAt).toBeInstanceOf(Date);
    expect(giveBack).toMatchObject(byHand);

    // Retail has no number to give back by, however often it is tried.
    await expect(client.receipts.resend({ id: giveBack?.id ?? '' })).resolves.toMatchObject(byHand);
    expect(sent.filter((one) => one.method === 'DELETE')).toEqual([]);
  });

  it('holds the receipt for what the buyer keeps while the one before may be out', async () => {
    const client = clientAs('org-ebarimt-silent-partial');
    await placeAt(client, 'store');
    const { beer } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'silent' });

    await client.settings.set({ ebarimt: true });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: beer, quantity: 2 }],
      payment: { cashAmount: 11200 },
    });

    state.posApi = 'up';
    await returned(client, sale.id, sale.lines[0]?.id ?? '', 1);

    const [, held] = await receiptsOf(client, sale.id);

    expect(held).toMatchObject({
      kind: 'put',
      status: 'failed',
      error:
        'An earlier receipt of this order may have been issued: look into it before sending this one',
    });
    expect(state.bills).toBe(1);

    // A person looked, and sends it.
    await client.receipts.resend({ id: held?.id ?? '' });

    const [before, kept] = await receiptsOf(client, sale.id);

    expect(before?.inactiveAt).toBeInstanceOf(Date);
    expect(kept).toMatchObject({ status: 'success', billId: 'BILL-2', totalAmount: 5600 });
  });

  it('cancels the receipt of an order returned before it was issued', async () => {
    const client = clientAs('org-ebarimt-early-return');
    await placeAt(client, 'store');
    const { water } = await productsIn(client);
    const { state } = fakeNetwork({ posApi: 'down' });

    await client.settings.set({ ebarimt: true });

    const sale = await soldOnce(client, water, 1100);

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([{ status: 'failed' }]);

    state.posApi = 'up';
    await client.orders.return({ id: sale.id });

    await expect(receiptsOf(client, sale.id)).resolves.toMatchObject([
      { kind: 'put', status: 'cancelled' },
    ]);
  });
});
