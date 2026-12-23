import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { type Client, clientAs, productIn, stockIn } from '#/test/member.ts';
import { pickAll } from '#/test/warehouse.ts';

const fake = fakeCore();

/** The plan's three warehouses: Mörön, Kharkhorin pulling from it first, a small one with none. */
const network = async (client: Client) => {
  const moron = await client.places.open({
    kind: 'warehouse',
    aimag: 'khovsgol',
    name: 'Мөрөн',
    departmentName: 'Мөрөн бөөний',
    gates: [{ name: 'Ундаа' }],
  });

  const kharkhorin = await client.places.open({
    kind: 'warehouse',
    aimag: 'ovorkhangai',
    name: 'Хархорин',
    departmentName: 'Хархорин бөөний',
    sourceBranchId: moron.branchId,
  });

  const small = await client.places.open({
    kind: 'warehouse',
    aimag: 'ovorkhangai',
    name: 'Жижиг агуулах',
    departmentName: 'Жижиг агуулах',
  });

  return { moron: moron.branchId, kharkhorin: kharkhorin.branchId, small: small.branchId };
};

const onHand = async (client: Client, productId: string, branchId: string) => {
  const [row] = (await client.stock.balances({ branchId, productIds: productId })).items;

  return { quantity: row?.quantity ?? 0, coming: row?.coming ?? 0 };
};

describe('a network of warehouses', () => {
  it('moves goods any way between them: 140 units throughout, ending 80, 35 and 25', async () => {
    const orgId = 'org-network';
    const client = clientAs(orgId);
    const places = await network(client);
    const water = await productIn(client, 'water', 200_000);

    const counts = async () => {
      const at = await Promise.all(
        [places.moron, places.kharkhorin, places.small].map((branchId) =>
          onHand(client, water, branchId),
        ),
      );

      return {
        moron: at[0]?.quantity ?? 0,
        kharkhorin: at[1]?.quantity ?? 0,
        small: at[2]?.quantity ?? 0,
        onTheRoad: at.reduce((sum, one) => sum + one.coming, 0),
      };
    };

    const total = async () => {
      const now = await counts();

      return now.moron + now.kharkhorin + now.small + now.onTheRoad;
    };

    /** A transfer asked, picked, shipped: what the destination receives comes later. */
    const send = async (from: string, to: string, quantity: number) => {
      const asked = await client.orders.create({
        kind: 'transfer',
        branchId: from,
        toBranchId: to,
        lines: [{ productId: water, quantity }],
      });

      await client.orders.accept({ id: asked.id });
      await pickAll(client, asked.id);
      await client.orders.ship({ id: asked.id });

      return asked.id;
    };

    await stockIn(client, places.moron, [{ productId: water, quantity: 100 }]);
    await stockIn(client, places.kharkhorin, [{ productId: water, quantity: 40 }]);
    await expect(counts()).resolves.toEqual({
      moron: 100,
      kharkhorin: 40,
      small: 0,
      onTheRoad: 0,
    });

    const first = await send(places.moron, places.kharkhorin, 20);

    await expect(counts()).resolves.toEqual({
      moron: 80,
      kharkhorin: 40,
      small: 0,
      onTheRoad: 20,
    });
    await expect(total()).resolves.toBe(140);

    // Nobody at Kharkhorin sells what is on the road.
    await expect(
      client.catalog.list({ branchId: places.kharkhorin, productIds: [water] }),
    ).resolves.toMatchObject({ items: [{ onHand: 40, free: 40, coming: 20 }] });

    await client.orders.receive({ id: first });
    await expect(counts()).resolves.toEqual({
      moron: 80,
      kharkhorin: 60,
      small: 0,
      onTheRoad: 0,
    });

    const second = await send(places.kharkhorin, places.small, 30);

    await expect(counts()).resolves.toEqual({
      moron: 80,
      kharkhorin: 30,
      small: 0,
      onTheRoad: 30,
    });
    await client.orders.receive({ id: second });
    await expect(counts()).resolves.toEqual({
      moron: 80,
      kharkhorin: 30,
      small: 30,
      onTheRoad: 0,
    });

    // Kharkhorin pulls from the small one without changing where it asks first.
    const back = await send(places.small, places.kharkhorin, 5);

    await expect(total()).resolves.toBe(140);
    await client.orders.receive({ id: back });
    await expect(counts()).resolves.toEqual({
      moron: 80,
      kharkhorin: 35,
      small: 25,
      onTheRoad: 0,
    });
    await expect(client.places.get({ branchId: places.kharkhorin })).resolves.toMatchObject({
      sourceBranchId: places.moron,
    });

    // No sale, debt, points or receipt comes of moving goods.
    await expect(
      client.reports.sales({ from: '2020-01-01', to: '2100-01-01' }),
    ).resolves.toMatchObject({ totals: { count: 0, total: 0 } });
    await expect(client.receipts.list({})).resolves.toMatchObject({ data: [] });

    // Sending goods to itself, or asking for a place a member does not work at, is refused.
    await expect(
      client.orders.create({
        kind: 'transfer',
        branchId: places.moron,
        toBranchId: places.moron,
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 400 });

    fake.restrict('hall-keeper', [places.small]);

    const smallKeeper = clientAs(
      orgId,
      [PERMISSIONS.stockView, PERMISSIONS.stockManage, PERMISSIONS.orderView],
      'hall-keeper',
    );

    await expect(
      smallKeeper.orders.create({
        kind: 'transfer',
        branchId: places.moron,
        toBranchId: places.kharkhorin,
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // The small warehouse asks Mörön: it may, and still sees nothing else of Mörön's.
    await expect(
      smallKeeper.orders.create({
        kind: 'transfer',
        branchId: places.moron,
        toBranchId: places.small,
        lines: [{ productId: water, quantity: 1 }],
      }),
    ).resolves.toMatchObject({ status: 'draft', toBranchId: places.small });
    await expect(smallKeeper.stock.balances({ branchId: places.moron })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    const seen = (await smallKeeper.orders.list({})).items;

    expect(seen).toHaveLength(3);
    expect(
      seen.every((order) => order.branchId === places.small || order.toBranchId === places.small),
    ).toBe(true);
    await expect(smallKeeper.orders.get({ id: first })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
