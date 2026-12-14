import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { withOrg } from '#/db/client.ts';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { clientAs, sorted, storeIn } from '#/test/member.ts';
import { stockedWarehouse } from '#/test/warehouse.ts';

fakeCore();

const Event = z.object({
  type: z.string(),
  subject_type: z.string().nullable(),
  subject_id: z.string().nullable(),
  entity_type: z.string().nullable(),
  entity_id: z.string().nullable(),
  notified: z.array(z.string()).nullable(),
});

const eventsOf = (orgId: string) =>
  withOrg(orgId, async (tx) =>
    z
      .array(Event)
      .parse(
        (
          await tx.execute(
            sql`select type, subject_type, subject_id, entity_type, entity_id, notify->'userIds' as notified from core_events`,
          )
        ).rows,
      ),
  );

describe('accepting orders', () => {
  it('refuses what is not free, cuts and drops lines, and makes a pick list per gate', async () => {
    const client = clientAs('org-accept');
    const at = await stockedWarehouse(client);
    const shop = await storeIn(client, 'Сэлэнгэ хүнс', { creditLimit: 50_000_000, creditDays: 14 });

    const order = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      payment: 'credit',
      lines: [
        { productId: at.water, quantity: 10 },
        { productId: at.milk, quantity: 4 },
        { productId: at.juice, quantity: 2 },
      ],
    });

    const [water, milk, juice] = order.lines;

    if (!water || !milk || !juice) throw new Error('three lines');

    expect(order).toMatchObject({ status: 'draft', payment: 'credit', number: 'БЗ-000001' });
    expect(order.deliveryDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(client.orders.accept({ id: order.id })).rejects.toMatchObject({
      code: 'SHORTAGE',
      status: 409,
      data: { lines: [{ lineId: water.id, productId: at.water, quantity: 10, free: 6 }] },
    });

    const accepted = await client.orders.accept({
      id: order.id,
      lines: [
        { lineId: water.id, quantity: 6 },
        { lineId: juice.id, quantity: 0 },
      ],
    });

    expect(accepted).toMatchObject({
      status: 'accepted',
      acceptedBy: 'user-org-accept',
      readyAt: null,
      total: 6 * 780_000 + 4 * 450_000,
    });
    expect(accepted.lines.map((line) => [line.quantity, line.requestedQuantity])).toEqual([
      [6, 10],
      [4, 4],
      [0, 2],
    ]);

    const { items } = await client.pickLists.list({ orderId: order.id });

    expect(sorted(items.map((list) => [list.gateBranchId, list.linesTotal, list.status]))).toEqual(
      sorted([
        [at.drinks, 1, 'open'],
        [at.cold, 1, 'open'],
      ]),
    );
    await expect(client.orders.accept({ id: order.id })).rejects.toMatchObject({
      code: 'NOT_DRAFT',
    });

    const next = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      lines: [{ productId: at.water, quantity: 1 }],
    });

    await expect(client.orders.accept({ id: next.id })).rejects.toMatchObject({
      code: 'SHORTAGE',
      data: { lines: [{ free: 0 }] },
    });
    await expect(
      client.orders.accept({
        id: next.id,
        lines: [{ lineId: next.lines[0]?.id ?? '', quantity: 0 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('refuses credit over the limit, and an overdue shop even cash on delivery', async () => {
    const client = clientAs('org-accept-credit');
    const at = await stockedWarehouse(client);
    const tight = await storeIn(client, 'Од мини маркет', { creditLimit: 100_000, creditDays: 14 });
    const cash = await storeIn(client, 'Бэлэн дэлгүүр');
    const milk = [{ productId: at.milk, quantity: 4 }];

    const asked = (companyId: string, payment: 'credit' | 'cod') =>
      client.orders.create({ kind: 'rep', branchId: at.branchId, companyId, payment, lines: milk });

    await expect(
      client.orders.accept({ id: (await asked(tight, 'credit')).id }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED', status: 400 });
    await expect(
      client.orders.accept({ id: (await asked(cash, 'credit')).id }),
    ).rejects.toMatchObject({ code: 'CREDIT_REFUSED' });
    await expect(
      client.orders.accept({ id: (await asked(cash, 'cod')).id }),
    ).resolves.toMatchObject({ status: 'accepted', payment: 'cod' });

    await client.credit.adjust({
      companyId: cash,
      amount: 100_000,
      dueAt: new Date('2026-01-01T00:00:00Z'),
      note: 'Old debt',
    });

    await expect(client.orders.accept({ id: (await asked(cash, 'cod')).id })).rejects.toMatchObject(
      { code: 'CREDIT_REFUSED' },
    );
    await expect(
      clientAs('org-accept-credit', [PERMISSIONS.orderSell]).orders.accept({ id: 'x' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('picks at the gates: a keeper works their own, a short pick cuts and reprices the order', async () => {
    const orgId = 'org-picking';
    const client = clientAs(orgId);
    const at = await stockedWarehouse(client, 'keeper');

    const shop = await storeIn(client, 'Нараа дэлгүүр', {
      creditLimit: 50_000_000,
      creditDays: 14,
    });

    const order = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      lines: [
        { productId: at.water, quantity: 6 },
        { productId: at.milk, quantity: 4 },
      ],
    });

    await client.orders.accept({ id: order.id });

    const keeper = clientAs(orgId, [PERMISSIONS.pickWork], 'keeper');
    const mine = (await keeper.pickLists.list({})).items;
    const all = (await client.pickLists.list({ orderId: order.id })).items;
    const cold = all.find((list) => list.gateBranchId === at.cold);
    const [drinks] = mine;

    if (!drinks || !cold) throw new Error('a list per gate');

    expect(mine.map((list) => list.gateBranchId)).toEqual([at.drinks]);
    expect(drinks).toMatchObject({ orderNumber: order.number, companyName: 'Нараа дэлгүүр' });
    await expect(keeper.pickLists.start({ id: cold.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(keeper.pickLists.get({ id: cold.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });

    const started = await keeper.pickLists.start({ id: drinks.id });
    const [line] = started.lines;

    if (!line) throw new Error('a line');

    expect(started).toMatchObject({ status: 'picking', pickerId: 'keeper' });
    expect(line).toMatchObject({
      productId: at.water,
      code: 'water',
      quantity: 6,
      pickedQuantity: null,
    });
    await expect(keeper.pickLists.finish({ id: drinks.id, packages: 1 })).rejects.toMatchObject({
      code: 'NOT_PICKED',
    });
    await expect(
      keeper.pickLists.pick({ id: drinks.id, lineId: line.id, pickedQuantity: 7 }),
    ).rejects.toMatchObject({ status: 400 });
    await keeper.pickLists.pick({ id: drinks.id, lineId: line.id, pickedQuantity: 4 });

    await expect(keeper.pickLists.finish({ id: drinks.id, packages: 2 })).resolves.toMatchObject({
      status: 'done',
      packages: 2,
      linesPicked: 1,
    });

    const cut = await client.orders.get({ id: order.id });

    expect(cut).toMatchObject({ readyAt: null, total: 4 * 780_000 + 4 * 450_000 });
    expect(cut.lines.map((one) => [one.quantity, one.requestedQuantity])).toEqual([
      [4, 6],
      [4, 4],
    ]);
    await expect(eventsOf(orgId)).resolves.toEqual([
      {
        type: 'retail.order.cut',
        subject_type: 'company',
        subject_id: shop,
        entity_type: 'retail.order',
        entity_id: order.id,
        notified: [`user-${orgId}`],
      },
    ]);

    const held = await client.stock.reservations({});

    expect(sorted(held.items.map((row) => [row.productId, row.quantity]))).toEqual(
      sorted([
        [at.water, 4],
        [at.milk, 4],
      ]),
    );

    const [coldLine] = (await client.pickLists.get({ id: cold.id })).lines;

    await client.pickLists.pick({ id: cold.id, lineId: coldLine?.id ?? '', pickedQuantity: 4 });
    await client.pickLists.finish({ id: cold.id, packages: 1 });

    expect((await client.orders.get({ id: order.id })).readyAt).toBeInstanceOf(Date);
    await expect(client.orders.list({ ready: true })).resolves.toMatchObject({
      items: [{ id: order.id }],
    });
    await expect(
      keeper.pickLists.pick({ id: drinks.id, lineId: line.id, pickedQuantity: 1 }),
    ).rejects.toMatchObject({ code: 'DONE' });
  });
});
