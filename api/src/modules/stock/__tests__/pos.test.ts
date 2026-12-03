import { describe, expect, it } from 'vite-plus/test';
import { balanceOf, type Client, clientAs } from '#/test/member.ts';
import { settlePosOrder } from '../pos.ts';
import type { PosOrder } from '../sales.ts';

const order = (fields: Partial<PosOrder> = {}): PosOrder => ({
  id: 'order-1',
  number: '0001',
  status: 'paid',
  branchId: 'shop',
  userId: 'cashier',
  paidAt: new Date('2026-12-01T10:00:00Z'),
  lines: [],
  ...fields,
});

const salesAnswers = (answer: PosOrder) => async () => answer;

const stocked = async (client: Client, productId: string, quantity: number, unitCost: number) => {
  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId: 'shop',
    lines: [{ productId, quantity, unitCost }],
  });

  await client.stockDocuments.post({ id: draft.id });
};

describe('POS orders', () => {
  it('takes a paid order out of stock once and puts it back once when it is returned', async () => {
    const client = clientAs('org-pos');

    await stocked(client, 'cola', 10, 2000);
    await stocked(client, 'cola', 10, 3000);

    const paid = order({
      lines: [
        { productId: 'cola', quantity: 2 },
        { productId: 'cola', quantity: 1 },
      ],
    });

    await settlePosOrder('org-pos', 'order-1', salesAnswers(paid));
    await settlePosOrder('org-pos', 'order-1', salesAnswers(paid));

    await expect(balanceOf(client, 'cola', 'shop')).resolves.toMatchObject({
      quantity: 17,
      value: 42500,
    });

    const returned = { ...paid, status: 'return' };

    await settlePosOrder('org-pos', 'order-1', salesAnswers(returned));
    await settlePosOrder('org-pos', 'order-1', salesAnswers(returned));

    await expect(balanceOf(client, 'cola', 'shop')).resolves.toMatchObject({
      quantity: 20,
      value: 50000,
    });

    const { items } = await client.stockDocuments.list({ search: 'POS order 0001' });

    expect(items.map((document) => [document.kind, document.status, document.note])).toEqual([
      ['receipt', 'posted', 'POS order 0001 returned'],
      ['issue', 'posted', 'POS order 0001'],
    ]);
    expect(items[1]).toMatchObject({
      referenceType: 'sales.pos_order',
      referenceId: 'order-1',
      createdBy: 'cashier',
      documentDate: new Date('2026-12-01T10:00:00Z'),
    });
  });

  it('records a sale the ledger had too little for, below 0', async () => {
    const client = clientAs('org-pos-short');

    await stocked(client, 'beer', 1, 4000);
    await settlePosOrder(
      'org-pos-short',
      'order-1',
      salesAnswers(order({ lines: [{ productId: 'beer', quantity: 3 }] })),
    );

    await expect(balanceOf(client, 'beer', 'shop')).resolves.toMatchObject({ quantity: -2 });
  });

  it('moves nothing for an order already returned when read, or one with no branch', async () => {
    const client = clientAs('org-pos-none');
    const lines = [{ productId: 'water', quantity: 1 }];

    await stocked(client, 'water', 5, 1000);
    await settlePosOrder(
      'org-pos-none',
      'order-1',
      salesAnswers(order({ status: 'return', lines })),
    );
    await settlePosOrder('org-pos-none', 'order-2', salesAnswers(order({ branchId: null, lines })));

    await expect(balanceOf(client, 'water', 'shop')).resolves.toMatchObject({ quantity: 5 });
    await expect(
      client.stockDocuments.list({ search: 'POS order' }).then(({ items }) => items),
    ).resolves.toEqual([]);
  });

  it("keeps one organisation's POS stock from another's", async () => {
    await settlePosOrder(
      'org-pos-a',
      'order-1',
      salesAnswers(order({ lines: [{ productId: 'juice', quantity: 2 }] })),
    );

    await expect(balanceOf(clientAs('org-pos-a'), 'juice', 'shop')).resolves.toMatchObject({
      quantity: -2,
    });
    await expect(balanceOf(clientAs('org-pos-b'), 'juice', 'shop')).resolves.toMatchObject({
      quantity: 0,
    });
  });
});
