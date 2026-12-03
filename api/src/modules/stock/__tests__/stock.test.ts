import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { PERMISSIONS } from '#/permissions.ts';
import { withOrg } from '#/db/client.ts';
import { balanceOf, type Client, clientAs } from '#/test/member.ts';

const posted = async (client: Client, input: Parameters<Client['stockDocuments']['create']>[0]) => {
  const draft = await client.stockDocuments.create(input);

  return client.stockDocuments.post({ id: draft.id });
};

const Jobs = z.array(z.object({ name: z.string(), dedupe_key: z.string().nullable() }));

describe('stock documents', () => {
  it('numbers each kind in turn and keeps a draft editable until it is posted', async () => {
    const client = clientAs('org-numbers');
    const first = await client.stockDocuments.create({ kind: 'receipt', branchId: 'b1' });
    const second = await client.stockDocuments.create({ kind: 'receipt', branchId: 'b1' });
    const issue = await client.stockDocuments.create({ kind: 'issue', branchId: 'b1' });

    expect([first.number, second.number, issue.number]).toEqual([
      'ОР-000001',
      'ОР-000002',
      'ЗА-000001',
    ]);
    expect(first).toMatchObject({ status: 'draft', createdBy: 'user-org-numbers', lines: [] });
    expect(first).not.toHaveProperty('orgId');

    const changed = await client.stockDocuments.update({
      id: first.id,
      branchId: 'b2',
      note: 'Агуулахаас',
      lines: [
        { productId: 'p2', quantity: 5, unitCost: 100 },
        { productId: 'p1', quantity: 3, unitCost: 200 },
      ],
    });

    expect(changed).toMatchObject({ kind: 'receipt', branchId: 'b2', note: 'Агуулахаас' });
    expect(changed.lines.map((line) => line.productId)).toEqual(['p2', 'p1']);

    await client.stockDocuments.post({ id: first.id });

    const refused = { code: 'DOCUMENT_POSTED', status: 409, defined: true };

    await expect(
      client.stockDocuments.update({ id: first.id, branchId: 'b2', lines: [] }),
    ).rejects.toMatchObject(refused);
    await expect(client.stockDocuments.remove({ id: first.id })).rejects.toMatchObject(refused);
    await expect(client.stockDocuments.post({ id: first.id })).rejects.toMatchObject(refused);
    await expect(client.stockDocuments.remove({ id: second.id })).resolves.toEqual({
      id: second.id,
    });
  });

  it('refuses fields that do not fit the kind, and an empty document at posting', async () => {
    const client = clientAs('org-checks');

    await expect(
      client.stockDocuments.create({ kind: 'transfer', branchId: 'b1' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.stockDocuments.create({ kind: 'transfer', branchId: 'b1', toBranchId: 'b1' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.stockDocuments.create({
        kind: 'receipt',
        branchId: 'b1',
        lines: [{ productId: 'p1', quantity: 0 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      client.stockDocuments.create({
        kind: 'receipt',
        branchId: 'b1',
        lines: [
          { productId: 'p1', quantity: 1 },
          { productId: 'p1', quantity: 2 },
        ],
      }),
    ).rejects.toMatchObject({ status: 400 });

    const empty = await client.stockDocuments.create({ kind: 'receipt', branchId: 'b1' });

    await expect(client.stockDocuments.post({ id: empty.id })).rejects.toMatchObject({
      code: 'EMPTY_DOCUMENT',
      status: 400,
    });
  });

  it('keeps the ledger: receipts add at cost, issues take at the average, never below 0', async () => {
    const client = clientAs('org-ledger');

    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: 'vodka', quantity: 10, unitCost: 30000 }],
    });
    await posted(client, {
      kind: 'receipt',
      branchId: 'shop',
      lines: [{ productId: 'vodka', quantity: 10, unitCost: 40000 }],
    });

    await expect(balanceOf(client, 'vodka', 'shop')).resolves.toMatchObject({
      quantity: 20,
      value: 700000,
    });

    await expect(
      posted(client, {
        kind: 'issue',
        branchId: 'shop',
        lines: [{ productId: 'vodka', quantity: 25 }],
      }),
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_STOCK',
      status: 409,
      data: { shortages: [{ productId: 'vodka', available: 20, requested: 25 }] },
    });

    await posted(client, {
      kind: 'issue',
      branchId: 'shop',
      lines: [{ productId: 'vodka', quantity: 4 }],
    });

    await expect(balanceOf(client, 'vodka', 'shop')).resolves.toMatchObject({
      quantity: 16,
      value: 560000,
    });

    const { items } = await client.stock.moves({ productId: 'vodka' });

    expect(items.map((move) => [move.documentKind, move.quantity])).toEqual([
      ['issue', -4],
      ['receipt', 10],
      ['receipt', 10],
    ]);
  });

  it('moves stock between branches, writes off by an act and sets it to a count', async () => {
    const client = clientAs('org-moves');

    await posted(client, {
      kind: 'receipt',
      branchId: 'store',
      lines: [{ productId: 'beer', quantity: 50, unitCost: 3000 }],
    });
    await posted(client, {
      kind: 'transfer',
      branchId: 'store',
      toBranchId: 'shop',
      lines: [{ productId: 'beer', quantity: 20 }],
    });

    await expect(balanceOf(client, 'beer', 'store')).resolves.toMatchObject({ quantity: 30 });
    await expect(balanceOf(client, 'beer', 'shop')).resolves.toMatchObject({
      quantity: 20,
      value: 60000,
    });

    await posted(client, {
      kind: 'adjustment',
      branchId: 'shop',
      lines: [{ productId: 'beer', quantity: -2 }],
    });

    const count = await posted(client, {
      kind: 'count',
      branchId: 'shop',
      lines: [{ productId: 'beer', quantity: 15 }],
    });

    expect(count.lines).toMatchObject([{ productId: 'beer', quantity: 15, systemQuantity: 18 }]);
    await expect(balanceOf(client, 'beer', 'shop')).resolves.toMatchObject({ quantity: 15 });
  });

  it('queues one copy to core per posted document', async () => {
    const client = clientAs('org-sync');

    const document = await posted(client, {
      kind: 'receipt',
      branchId: 'b1',
      lines: [{ productId: 'water', quantity: 6, unitCost: 1000 }],
    });

    const jobs = await withOrg('org-sync', (tx) =>
      tx.execute(sql`select name, dedupe_key from test_core_jobs`),
    );

    expect(Jobs.parse(jobs.rows)).toEqual([{ name: 'stock.sync', dedupe_key: document.id }]);
  });

  it('keeps organisations apart and refuses members without the permission', async () => {
    const owner = clientAs('org-own');

    const draft = await owner.stockDocuments.create({
      kind: 'receipt',
      branchId: 'b1',
      lines: [{ productId: 'wine', quantity: 1 }],
    });

    await expect(clientAs('org-other').stockDocuments.get({ id: draft.id })).rejects.toMatchObject({
      status: 404,
    });

    const staff = clientAs('org-own', [PERMISSIONS.stockView, PERMISSIONS.stockManage]);

    await expect(staff.stockDocuments.post({ id: draft.id })).rejects.toMatchObject({
      status: 403,
    });
    await expect(clientAs('org-own', []).stock.balances({})).rejects.toMatchObject({ status: 403 });
  });
});
