import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { balanceOf, clientAs, placeAt, productIn } from '#/test/member.ts';

describe('setting a posted receipt right', () => {
  it('keeps the receipt as posted and links a correction: 110 typed for 100 comes down by 10', async () => {
    const client = clientAs('org-correct');

    await placeAt(client, 'warehouse', 'warehouse');

    const water = await productIn(client, 'water', 200_000);
    const milk = await productIn(client, 'milk', 300_000);

    const draft = await client.stockDocuments.create({
      kind: 'receipt',
      branchId: 'warehouse',
      lines: [
        { productId: water, quantity: 110, unitCost: 150_000 },
        { productId: milk, quantity: 20, unitCost: 250_000, lotNumber: 'M-1' },
      ],
    });

    const receipt = await client.stockDocuments.post({ id: draft.id });

    await expect(balanceOf(client, water, 'warehouse')).resolves.toMatchObject({ quantity: 110 });
    await expect(
      client.stockDocuments.correct({
        id: receipt.id,
        reason: 'Тоо буруу шивсэн',
        lines: [{ productId: water, quantity: 110 }],
      }),
    ).rejects.toMatchObject({ code: 'NOTHING_CHANGES' });
    await expect(
      client.stockDocuments.correct({
        id: receipt.id,
        reason: 'Өөр бараа',
        lines: [{ productId: milk, quantity: 5 }],
      }),
    ).rejects.toMatchObject({ status: 400 });

    const correction = await client.stockDocuments.correct({
      id: receipt.id,
      reason: 'Тоо буруу шивсэн',
      lines: [{ productId: water, quantity: 100 }],
    });

    expect(correction).toMatchObject({
      kind: 'correction',
      status: 'posted',
      number: 'ЗЛ-000001',
      note: 'Тоо буруу шивсэн',
      referenceType: 'retail.stock_document',
      referenceId: receipt.id,
      createdBy: 'user-org-correct',
      lines: [{ productId: water, quantity: -10, unitCost: 150_000 }],
    });
    expect(correction.postedAt).toBeInstanceOf(Date);
    await expect(balanceOf(client, water, 'warehouse')).resolves.toMatchObject({ quantity: 100 });
    await expect(client.stockDocuments.get({ id: receipt.id })).resolves.toMatchObject({
      status: 'posted',
      lines: [
        { productId: water, quantity: 110 },
        { productId: milk, quantity: 20 },
      ],
    });
    await expect(client.stockDocuments.corrections({ id: receipt.id })).resolves.toMatchObject({
      items: [{ id: correction.id, lines: [{ quantity: -10 }] }],
    });

    // Sold or held goods do not come off: the balance would stop matching what happened.
    const held = await client.orders.create({
      kind: 'pos',
      branchId: 'warehouse',
      lines: [{ productId: milk, quantity: 18 }],
    });

    await expect(
      client.stockDocuments.correct({
        id: receipt.id,
        reason: 'Сүү 10 ирсэн',
        lines: [{ productId: milk, lotNumber: 'M-1', quantity: 10 }],
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK' });
    await expect(client.stockDocuments.corrections({ id: receipt.id })).resolves.toMatchObject({
      items: [{ id: correction.id }],
    });
    await client.orders.remove({ id: held.id });
    await expect(
      client.stockDocuments.correct({
        id: receipt.id,
        reason: 'Сүү 10 ирсэн',
        lines: [{ productId: milk, lotNumber: 'M-1', quantity: 10 }],
      }),
    ).resolves.toMatchObject({ lines: [{ productId: milk, quantity: -10, lotNumber: 'M-1' }] });
    await expect(balanceOf(client, milk, 'warehouse')).resolves.toMatchObject({ quantity: 10 });
    await expect(
      clientAs('org-correct', [
        PERMISSIONS.stockView,
        PERMISSIONS.stockManage,
      ]).stockDocuments.correct({
        id: receipt.id,
        reason: 'x',
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      client.stockDocuments.create({
        kind: 'correction',
        branchId: 'warehouse',
        lines: [{ productId: water, quantity: -1 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
