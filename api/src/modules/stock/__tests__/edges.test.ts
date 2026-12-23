import { describe, expect, it } from 'vite-plus/test';
import { balanceOf, type Client, clientAs, productIn, placeAt } from '#/test/member.ts';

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
  it('counts each lot by its number, and the whole product without one', async () => {
    const client = clientAs('org-count-lots');
    await placeAt(client, 'shop');
    const milk = await productIn(client, 'milk');

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [
        { productId: milk, quantity: 10, lotNumber: 'M1', expiresAt: january },
        { productId: milk, quantity: 5, lotNumber: 'M2', expiresAt: march },
      ],
    });

    const count = await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [
        { productId: milk, quantity: 10, lotNumber: 'M1' },
        { productId: milk, quantity: 4, lotNumber: 'M2' },
      ],
    });

    expect(count.lines).toMatchObject([
      { lotNumber: 'M1', quantity: 10, systemQuantity: 10 },
      { lotNumber: 'M2', quantity: 4, systemQuantity: 5 },
    ]);
    await expect(balanceOf(client, milk, 'shop')).resolves.toMatchObject({ quantity: 14 });
    await expect(lotsLeft(client)).resolves.toEqual(['M1 shop 10', 'M2 shop 4']);

    await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [{ productId: milk, quantity: 12 }],
    });

    await expect(lotsLeft(client)).resolves.toEqual(['M1 shop 8', 'M2 shop 4']);
  });

  it('lets a till sale take stock below 0, and a count set it right', async () => {
    const client = clientAs('org-negative');
    await placeAt(client, 'shop');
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

    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({ quantity: -3 });

    await client.orders.checkout({
      kind: 'pos',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 1 }],
      payment: { cashAmount: 2000 },
    });

    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({ quantity: -4 });

    const count = await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [{ productId: soda, quantity: 2 }],
    });

    expect(count.lines).toMatchObject([{ quantity: 2, systemQuantity: -4 }]);
    await expect(balanceOf(client, soda, 'shop')).resolves.toMatchObject({ quantity: 2 });
  });

  it('keeps a lot’s first expiry date, and gives a sale back into it', async () => {
    const client = clientAs('org-lot-twice');
    await placeAt(client, 'shop');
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

    await expect(balanceOf(client, draft, 'shop')).resolves.toMatchObject({ quantity: 10 });
    await expect(lotsLeft(client)).resolves.toEqual(['L1 shop 10']);

    const [lot] = (await client.stock.lots({})).items;

    expect(lot).toMatchObject({ expiresAt: january });
  });

  it('posts a draft once when two members post it at the same time', async () => {
    const client = clientAs('org-post-twice');
    await placeAt(client, 'shop');
    const tea = await productIn(client, 'tea');

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: tea, quantity: 3, unitCost: 10 }],
    });

    const results = await Promise.allSettled([
      client.stockDocuments.post({ id: draft.id }),
      client.stockDocuments.post({ id: draft.id }),
    ]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(balanceOf(client, tea, 'shop')).resolves.toMatchObject({ quantity: 3 });
  });
});
