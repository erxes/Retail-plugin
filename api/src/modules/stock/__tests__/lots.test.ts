import { describe, expect, it } from 'vite-plus/test';
import { type Client, clientAs } from '#/test/member.ts';
import { settlePosOrder } from '../pos.ts';

const january = new Date('2027-01-15T00:00:00Z');
const march = new Date('2027-03-15T00:00:00Z');

const posted = async (client: Client, input: Parameters<Client['stockDocuments']['create']>[0]) => {
  const draft = await client.stockDocuments.create(input);

  return client.stockDocuments.post({ id: draft.id });
};

const twoLots = (client: Client) =>
  posted(client, {
    kind: 'receipt',
    branchId: 'warehouse',
    lines: [
      { productId: 'draft', quantity: 10, unitCost: 3000, lotNumber: 'L-MAR', expiresAt: march },
      { productId: 'draft', quantity: 10, unitCost: 3000, lotNumber: 'L-JAN', expiresAt: january },
    ],
  });

const lotsLeft = async (client: Client) =>
  (await client.stock.lots({})).items.map(
    (lot) => `${lot.lotNumber} ${lot.branchId} ${lot.quantity}`,
  );

describe('lots and expiry dates', () => {
  it('takes goods from the lots that expire first, and moves lots between branches', async () => {
    const client = clientAs('org-lots');

    await twoLots(client);
    await posted(client, {
      kind: 'issue',
      branchId: 'warehouse',
      lines: [{ productId: 'draft', quantity: 12 }],
    });

    await expect(lotsLeft(client)).resolves.toEqual(['L-MAR warehouse 8']);

    await posted(client, {
      kind: 'transfer',
      branchId: 'warehouse',
      toBranchId: 'shop',
      lines: [{ productId: 'draft', quantity: 5 }],
    });

    await expect(lotsLeft(client)).resolves.toEqual(['L-MAR shop 5', 'L-MAR warehouse 3']);

    const [lot] = (await client.stock.lots({})).items;

    expect(lot).toMatchObject({ expiresAt: march, value: 15000 });
  });

  it('puts a returned POS sale back into the lots it left', async () => {
    const client = clientAs('org-lots-pos');

    await twoLots(client);

    const sale = {
      id: 'order-1',
      number: '0001',
      branchId: 'warehouse',
      userId: null,
      paidAt: new Date('2026-12-01T10:00:00Z'),
      lines: [{ productId: 'draft', quantity: 3 }],
    };

    await settlePosOrder('org-lots-pos', 'order-1', async () => ({ ...sale, status: 'paid' }));

    await expect(lotsLeft(client)).resolves.toEqual(['L-JAN warehouse 7', 'L-MAR warehouse 10']);

    await settlePosOrder('org-lots-pos', 'order-1', async () => ({ ...sale, status: 'return' }));

    await expect(lotsLeft(client)).resolves.toEqual(['L-JAN warehouse 10', 'L-MAR warehouse 10']);
  });

  it('refuses an expiry date with no lot, and a product twice in one lot', async () => {
    const client = clientAs('org-lots-checks');

    await expect(
      client.stockDocuments.create({
        kind: 'receipt',
        branchId: 'b1',
        lines: [{ productId: 'draft', quantity: 1, expiresAt: march }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.stockDocuments.create({
        kind: 'receipt',
        branchId: 'b1',
        lines: [
          { productId: 'draft', quantity: 1, lotNumber: 'L1' },
          { productId: 'draft', quantity: 2, lotNumber: 'L1' },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
