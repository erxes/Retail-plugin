import { describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { clientAs, productIn, stockIn } from '#/test/member.ts';

const fake = fakeCore();

describe('the places a member works at', () => {
  it('keeps lists, details, boards and writes to them, even when another place is named', async () => {
    const orgId = 'org-access';
    const owner = clientAs(orgId);

    const [mine, theirs] = await Promise.all(
      ['Мөрөн', 'Хархорин'].map((name) =>
        owner.places.open({
          kind: 'warehouse',
          aimag: 'khovsgol',
          name,
          departmentName: `${name} бөөний`,
        }),
      ),
    );

    const water = await productIn(owner, 'water', 200_000);

    await stockIn(owner, mine?.branchId ?? '', [{ productId: water, quantity: 10 }]);
    await stockIn(owner, theirs?.branchId ?? '', [{ productId: water, quantity: 20 }]);

    const theirOrder = await owner.orders.create({
      kind: 'rep',
      branchId: theirs?.branchId ?? '',
      lines: [{ productId: water, quantity: 1 }],
    });

    fake.restrict('moron-manager', [mine?.branchId ?? '']);

    const manager = clientAs(orgId, undefined, 'moron-manager');
    const other = theirs?.branchId ?? '';
    const refused = { code: 'FORBIDDEN' };

    await expect(manager.me.get({})).resolves.toMatchObject({ placeIds: [mine?.branchId] });
    await expect(manager.places.list({ mine: true })).resolves.toMatchObject({
      items: [{ name: 'Мөрөн' }],
    });
    // Every place stays in the picker of where to ask goods from.
    await expect(manager.places.list({})).resolves.toMatchObject({
      items: [{ name: 'Мөрөн' }, { name: 'Хархорин' }],
    });

    await expect(manager.stock.balances({})).resolves.toMatchObject({
      items: [{ branchId: mine?.branchId, quantity: 10 }],
    });
    await expect(manager.stock.balances({ branchId: other })).rejects.toMatchObject(refused);
    await expect(manager.stockDocuments.list({})).resolves.toMatchObject({
      items: [{ branchId: mine?.branchId }],
    });
    await expect(
      manager.stockDocuments.create({ kind: 'receipt', branchId: other }),
    ).rejects.toMatchObject(refused);
    await expect(manager.orders.list({})).resolves.toMatchObject({ items: [] });
    await expect(manager.orders.get({ id: theirOrder.id })).rejects.toMatchObject(refused);
    await expect(manager.orders.accept({ id: theirOrder.id })).rejects.toMatchObject(refused);
    await expect(
      manager.orders.create({
        kind: 'rep',
        branchId: other,
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).rejects.toMatchObject(refused);
    await expect(manager.catalog.list({ branchId: other })).rejects.toMatchObject(refused);
    await expect(manager.fulfilment.board({ branchId: other })).rejects.toMatchObject(refused);
    await expect(manager.dashboard.overview({ branchId: other })).rejects.toMatchObject(refused);
    await expect(
      manager.reports.movement({ from: '2026-01-01', to: '2026-12-31', branchId: other }),
    ).rejects.toMatchObject(refused);
    await expect(manager.places.update({ branchId: other, address: 'x' })).rejects.toMatchObject(
      refused,
    );
    await expect(
      manager.places.addGate({ warehouseBranchId: other, name: 'Хаалга' }),
    ).rejects.toMatchObject(refused);
    await expect(manager.stock.reservations({})).resolves.toMatchObject({ items: [] });
    await expect(owner.stock.reservations({})).resolves.toMatchObject({
      items: [{ referenceId: theirOrder.id }],
    });
  });
});
