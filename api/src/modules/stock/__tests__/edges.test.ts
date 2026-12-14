import { describe, expect, it } from 'vite-plus/test';
import { balanceOf, type Client, clientAs, productIn } from '#/test/member.ts';

const january = new Date('2027-01-15T00:00:00Z');
const march = new Date('2027-03-15T00:00:00Z');

const posted = async (client: Client, input: Parameters<Client['stockDocuments']['create']>[0]) => {
  const draft = await client.stockDocuments.create(input);

  return client.stockDocuments.post({ id: draft.id });
};

const lotsLeft = async (client: Client) =>
  (await client.stock.lots({})).items.map(
    (lot) => `${lot.lotNumber} ${lot.branchId} ${lot.quantity}`,
  );

describe('stock edges', () => {
  it('counts a lot and the goods with no lot apart when a count lists both', async () => {
    const client = clientAs('org-count-lots');

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [
        { productId: 'milk', quantity: 10, unitCost: 1000, lotNumber: 'M1', expiresAt: january },
        { productId: 'milk', quantity: 5, unitCost: 1000 },
      ],
    });

    const count = await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [
        { productId: 'milk', quantity: 10, lotNumber: 'M1' },
        { productId: 'milk', quantity: 4 },
      ],
    });

    expect(count.lines).toMatchObject([
      { lotNumber: 'M1', quantity: 10, systemQuantity: 10 },
      { lotNumber: null, quantity: 4, systemQuantity: 5 },
    ]);
    await expect(balanceOf(client, 'milk', 'shop')).resolves.toMatchObject({
      quantity: 14,
      value: 14000,
    });
    await expect(lotsLeft(client)).resolves.toEqual(['M1 shop 10']);

    await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [{ productId: 'milk', quantity: 12 }],
    });

    await expect(lotsLeft(client)).resolves.toEqual(['M1 shop 8']);
  });

  it('keeps the cost of goods counted or bought back into stock that went below 0', async () => {
    const client = clientAs('org-negative');
    const soda = await productIn(client, 'soda', 2000);

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 5, unitCost: 100 }],
    });
    await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 8 }],
      payment: { cashAmount: 16_000 },
    });

    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({
      quantity: -3,
      value: -300,
    });

    await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 1 }],
      payment: { cashAmount: 2000 },
    });

    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({
      quantity: -4,
      value: -400,
    });

    await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 2 }],
    });

    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({
      quantity: 2,
      value: 200,
    });
  });

  it('gives a sale back into a lot that came in twice with two expiry dates', async () => {
    const client = clientAs('org-lot-twice');
    const draft = await productIn(client, 'draft', 5000);

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [
        { productId: draft, quantity: 5, unitCost: 3000, lotNumber: 'L1', expiresAt: january },
      ],
    });
    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: draft, quantity: 5, unitCost: 3000, lotNumber: 'L1', expiresAt: march }],
    });

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: draft, quantity: 8 }],
      payment: { cashAmount: 40_000 },
    });

    await expect(lotsLeft(client)).resolves.toEqual(['L1 shop 2']);

    await client.orders.return({ id: sale.id });

    await expect(balanceOf(client, draft, 'shop')).resolves.toMatchObject({
      quantity: 10,
      value: 30000,
    });
    await expect(lotsLeft(client)).resolves.toEqual(['L1 shop 8', 'L1 shop 2']);
  });

  it('posts a draft once when two members post it at the same time', async () => {
    const client = clientAs('org-post-twice');

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: 'tea', quantity: 3, unitCost: 10 }],
    });

    const results = await Promise.allSettled([
      client.stockDocuments.post({ id: draft.id }),
      client.stockDocuments.post({ id: draft.id }),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(balanceOf(client, 'tea', 'shop')).resolves.toMatchObject({ quantity: 3 });
  });
});
