import { describe, expect, it } from 'vite-plus/test';
import { balanceOf, clientAs } from '#/test/member.ts';
import { settleDeal } from '../deals.ts';
import type { Deal } from '../sales.ts';

const deal = (fields: Partial<Deal> = {}): Deal => ({
  id: 'deal-1',
  number: 'D-0042',
  name: 'Store 7 weekly order',
  probability: 'won',
  branchIds: ['shop'],
  createdBy: 'rep',
  lines: [
    { productId: 'draft', quantity: 24, used: true, branchId: 'warehouse' },
    { productId: 'khujirt', quantity: 12, used: true, branchId: null },
    { productId: null, quantity: 1, used: true, branchId: null },
    { productId: 'unused', quantity: 5, used: false, branchId: null },
  ],
  ...fields,
});

const salesAnswers = (answer: Deal | null) => async () => answer;

const balances = async (orgId: string) => {
  const client = clientAs(orgId);

  return [
    (await balanceOf(client, 'draft', 'warehouse')).quantity,
    (await balanceOf(client, 'khujirt', 'shop')).quantity,
    (await balanceOf(client, 'unused', 'shop')).quantity,
  ];
};

describe('sales deals', () => {
  it('takes a won deal from stock, follows its product changes, and returns it when it leaves won', async () => {
    const won = deal();

    await settleDeal('org-deal', 'deal-1', 'rep', salesAnswers(won));
    await settleDeal('org-deal', 'deal-1', 'rep', salesAnswers(won));

    await expect(balances('org-deal')).resolves.toEqual([-24, -12, 0]);

    const changed = deal({
      lines: [
        { productId: 'draft', quantity: 30, used: true, branchId: 'warehouse' },
        { productId: 'khujirt', quantity: 4, used: true, branchId: null },
      ],
    });

    await settleDeal('org-deal', 'deal-1', 'rep', salesAnswers(changed));

    await expect(balances('org-deal')).resolves.toEqual([-30, -4, 0]);

    await settleDeal('org-deal', 'deal-1', 'rep', salesAnswers(deal({ probability: '50' })));

    await expect(balances('org-deal')).resolves.toEqual([0, 0, 0]);

    const { items } = await clientAs('org-deal').stockDocuments.list({ search: 'D-0042' });

    expect(items.every((document) => document.referenceType === 'sales.deal')).toBe(true);
    expect(items.map((document) => document.kind).toSorted()).toEqual([
      'issue',
      'issue',
      'issue',
      'receipt',
      'receipt',
      'receipt',
    ]);
  });

  it('holds an open deal’s goods until it is won, lost or archived', async () => {
    const client = clientAs('org-deal-hold');

    const held = async () =>
      (await client.stock.reservations({})).items
        .map((line) => `${line.productId} ${line.branchId} ${line.quantity} ${line.note}`)
        .toSorted();

    const open = deal({ probability: '50' });

    await settleDeal('org-deal-hold', 'deal-1', 'rep', salesAnswers(open));
    await settleDeal('org-deal-hold', 'deal-1', 'rep', salesAnswers(open));

    await expect(held()).resolves.toEqual([
      'draft warehouse 24 Deal D-0042',
      'khujirt shop 12 Deal D-0042',
    ]);
    await expect(balances('org-deal-hold')).resolves.toEqual([0, 0, 0]);

    await settleDeal('org-deal-hold', 'deal-1', 'rep', salesAnswers(deal()));

    await expect(held()).resolves.toEqual([]);
    await expect(balances('org-deal-hold')).resolves.toEqual([-24, -12, 0]);

    await settleDeal('org-deal-hold', 'deal-2', 'rep', salesAnswers(deal({ probability: '10' })));
    await settleDeal(
      'org-deal-hold',
      'deal-2',
      'rep',
      salesAnswers(deal({ probability: '10', archivedAt: new Date() })),
    );
    await settleDeal('org-deal-hold', 'deal-3', 'rep', salesAnswers(deal({ probability: '10' })));
    await settleDeal('org-deal-hold', 'deal-3', 'rep', salesAnswers(deal({ probability: 'lost' })));

    await expect(held()).resolves.toEqual([]);
    await expect(
      clientAs('org-deal-hold-other')
        .stock.reservations({})
        .then(({ items }) => items),
    ).resolves.toEqual([]);
  });

  it('returns a deleted deal and skips lines with no branch to take from', async () => {
    const twoBranches = deal({ branchIds: ['shop', 'kiosk'] });

    await settleDeal('org-deal-gone', 'deal-1', null, salesAnswers(twoBranches));

    await expect(balances('org-deal-gone')).resolves.toEqual([-24, 0, 0]);

    await settleDeal('org-deal-gone', 'deal-1', null, salesAnswers(null));

    await expect(balances('org-deal-gone')).resolves.toEqual([0, 0, 0]);
  });
});
