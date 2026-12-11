import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { balanceOf, type Client, clientAs, companyIn, productIn } from '#/test/member.ts';

type Catalog = { redbull: string; decordi: string };

const catalogIn = async (client: Client): Promise<Catalog> => ({
  redbull: await productIn(client, 'redbull'),
  decordi: await productIn(client, 'decordi'),
});

const sentOrder = async (client: Client, { redbull, decordi }: Catalog) => {
  const draft = await client.purchaseOrders.create({
    supplierId: await companyIn(client, 'Red Bull Mongolia'),
    branchId: 'store',
    lines: [
      { productId: redbull, quantity: 100, unitCost: 2000 },
      { productId: decordi, quantity: 20, unitCost: 30000 },
    ],
  });

  return client.purchaseOrders.send({ id: draft.id });
};

describe('purchase orders', () => {
  it('numbers orders, keeps a draft editable and stops changes once it is sent', async () => {
    const client = clientAs('org-po-draft');
    const s1 = await companyIn(client, 'MCS Coca-Cola');
    const s2 = await companyIn(client, 'APU');
    const { redbull } = await catalogIn(client);

    await expect(
      client.purchaseOrders.create({ supplierId: 'no-such-company', branchId: 'b1' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const draft = await client.purchaseOrders.create({ supplierId: s1, branchId: 'b1' });

    expect(draft).toMatchObject({ number: 'ХА-000001', status: 'draft', total: 0, lines: [] });
    await expect(client.purchaseOrders.send({ id: draft.id })).rejects.toMatchObject({
      code: 'EMPTY_ORDER',
      status: 400,
    });

    const changed = await client.purchaseOrders.update({
      id: draft.id,
      supplierId: s2,
      branchId: 'b1',
      note: 'Red Bull, 12-р сар',
      lines: [{ productId: redbull, quantity: 10, unitCost: 2000 }],
    });

    expect(changed).toMatchObject({ supplierId: s2, total: 20000, quantity: 10 });

    for (const search of ['xa-0000', 'ХА-000001', 'red bull']) {
      const { items } = await client.purchaseOrders.list({ search });

      expect(items.map((order) => order.id)).toEqual([draft.id]);
    }

    await expect(client.purchaseOrders.list({ search: 'XB' })).resolves.toMatchObject({
      items: [],
    });

    const sent = await client.purchaseOrders.send({ id: draft.id });

    expect(sent).toMatchObject({ status: 'ordered', orderedBy: 'user-org-po-draft' });

    const column = (status: string) =>
      client.purchaseOrders.list({
        filter: JSON.stringify({
          match: 'all',
          rules: [
            { path: 'subject.status', op: 'eq', value: status },
            { match: 'all', rules: [{ path: 'subject.supplierId', op: 'in', value: [s2] }] },
          ],
        }),
      });

    await expect(column('ordered')).resolves.toMatchObject({ items: [{ id: draft.id }] });
    await expect(column('draft')).resolves.toMatchObject({ items: [] });
    await expect(
      client.purchaseOrders.update({ id: draft.id, supplierId: s2, branchId: 'b1' }),
    ).rejects.toMatchObject({ code: 'NOT_DRAFT', status: 409 });
    await expect(client.purchaseOrders.remove({ id: draft.id })).rejects.toMatchObject({
      code: 'NOT_DRAFT',
    });
  });

  it('receives deliveries into stock at their landed cost until all of it has arrived', async () => {
    const client = clientAs('org-po-receive');
    const catalog = await catalogIn(client);
    const { redbull, decordi } = catalog;
    const order = await sentOrder(client, catalog);

    const partly = await client.purchaseOrders.receive({
      id: order.id,
      extraCost: 70000,
      lines: [
        { productId: redbull, quantity: 50 },
        { productId: decordi, quantity: 20 },
      ],
    });

    expect(partly).toMatchObject({ status: 'ordered', quantity: 120, receivedQuantity: 70 });
    await expect(balanceOf(client, redbull, 'store')).resolves.toMatchObject({
      quantity: 50,
      value: 110000,
    });
    await expect(balanceOf(client, decordi, 'store')).resolves.toMatchObject({
      quantity: 20,
      value: 660000,
    });

    await expect(
      client.purchaseOrders.receive({
        id: order.id,
        lines: [{ productId: redbull, quantity: 60 }],
      }),
    ).rejects.toMatchObject({
      code: 'TOO_MANY',
      data: { excess: [{ productId: redbull, outstanding: 50, received: 60 }] },
    });

    const done = await client.purchaseOrders.receive({
      id: order.id,
      lines: [{ productId: redbull, quantity: 50 }],
    });

    expect(done.status).toBe('received');
    expect(done.deliveries.map((delivery) => delivery.number)).toEqual(['ОР-000001', 'ОР-000002']);
    await expect(balanceOf(client, redbull, 'store')).resolves.toMatchObject({
      quantity: 100,
      value: 210000,
    });

    const [receipt] = (await client.stockDocuments.list({ search: order.number })).items;

    expect(receipt).toMatchObject({
      kind: 'receipt',
      status: 'posted',
      referenceType: 'retail.purchase_order',
      referenceId: order.id,
    });
  });

  it('cancels a sent order nothing has arrived for, and only that', async () => {
    const client = clientAs('org-po-cancel');
    const catalog = await catalogIn(client);
    const { redbull } = catalog;
    const untouched = await sentOrder(client, catalog);
    const started = await sentOrder(client, catalog);

    await expect(client.purchaseOrders.cancel({ id: untouched.id })).resolves.toMatchObject({
      status: 'cancelled',
    });
    await expect(
      client.purchaseOrders.receive({
        id: untouched.id,
        lines: [{ productId: redbull, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_ORDERED' });

    await client.purchaseOrders.receive({
      id: started.id,
      lines: [{ productId: redbull, quantity: 1 }],
    });
    await expect(client.purchaseOrders.cancel({ id: started.id })).rejects.toMatchObject({
      code: 'HAS_DELIVERIES',
    });
  });

  it('stocks only the goods accepted, keeps what was turned away and why, and closes short', async () => {
    const client = clientAs('org-po-reject');
    const catalog = await catalogIn(client);
    const { redbull, decordi } = catalog;
    const order = await sentOrder(client, catalog);

    const checked = await client.purchaseOrders.receive({
      id: order.id,
      note: '5 cans dented',
      lines: [
        { productId: redbull, quantity: 45, rejected: 5, rejectReason: 'damaged' },
        { productId: decordi, quantity: 0, rejected: 2, rejectReason: 'expired' },
      ],
    });

    expect(checked).toMatchObject({ status: 'ordered', receivedQuantity: 45, rejectedQuantity: 7 });
    expect(checked.lines).toEqual([
      expect.objectContaining({ productId: redbull, receivedQuantity: 45, rejectedQuantity: 5 }),
      expect.objectContaining({ productId: decordi, receivedQuantity: 0, rejectedQuantity: 2 }),
    ]);
    await expect(balanceOf(client, redbull, 'store')).resolves.toMatchObject({ quantity: 45 });
    await expect(balanceOf(client, decordi, 'store')).resolves.toMatchObject({ quantity: 0 });

    const [receipt] = (await client.stockDocuments.list({ search: order.number })).items;

    expect(receipt?.note).toBe(`Purchase order ${order.number}: 5 cans dented`);

    const refused = await client.purchaseOrders.receive({
      id: order.id,
      lines: [{ productId: decordi, quantity: 0, rejected: 1, rejectReason: 'wrong_item' }],
    });

    expect(refused.deliveries).toHaveLength(1);
    expect(refused.lines[1]).toMatchObject({ rejectedQuantity: 3 });
    expect(
      refused.rejections
        .map(({ productId, quantity, reason, note }) => ({ productId, quantity, reason, note }))
        .toSorted((a, b) => a.reason.localeCompare(b.reason)),
    ).toEqual([
      { productId: redbull, quantity: 5, reason: 'damaged', note: '5 cans dented' },
      { productId: decordi, quantity: 2, reason: 'expired', note: '5 cans dented' },
      { productId: decordi, quantity: 1, reason: 'wrong_item', note: '' },
    ]);

    await expect(
      client.purchaseOrders.receive({
        id: order.id,
        lines: [{ productId: redbull, quantity: 0, rejected: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      client.purchaseOrders.receive({
        id: order.id,
        lines: [{ productId: 'monster', quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_ON_ORDER', data: { productIds: ['monster'] } });
    await expect(
      client.purchaseOrders.receive({
        id: order.id,
        extraCost: 5000,
        lines: [{ productId: redbull, quantity: 0, rejected: 1, rejectReason: 'other' }],
      }),
    ).rejects.toMatchObject({ code: 'COST_WITHOUT_GOODS' });

    const closed = await client.purchaseOrders.close({ id: order.id });

    expect(closed).toMatchObject({ status: 'received', quantity: 120, receivedQuantity: 45 });
    await expect(client.purchaseOrders.close({ id: order.id })).rejects.toMatchObject({
      code: 'NOT_ORDERED',
    });

    const untouched = await sentOrder(client, catalog);

    await expect(client.purchaseOrders.close({ id: untouched.id })).rejects.toMatchObject({
      code: 'NOTHING_ARRIVED',
    });
    await expect(
      clientAs('org-po-reject', [PERMISSIONS.purchaseView]).purchaseOrders.close({
        id: untouched.id,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('keeps organisations apart and refuses members without the permission', async () => {
    const own = clientAs('org-po-own');
    const catalog = await catalogIn(own);
    const { redbull } = catalog;
    const order = await sentOrder(own, catalog);

    await expect(
      clientAs('org-po-other').purchaseOrders.get({ id: order.id }),
    ).rejects.toMatchObject({ status: 404 });

    const viewer = clientAs('org-po-own', [PERMISSIONS.purchaseView, PERMISSIONS.purchaseManage]);

    await expect(viewer.purchaseOrders.list({})).resolves.toMatchObject({
      items: [{ id: order.id, total: 800000 }],
    });
    await expect(
      viewer.purchaseOrders.receive({
        id: order.id,
        lines: [{ productId: redbull, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(clientAs('org-po-own', []).purchaseOrders.list({})).rejects.toMatchObject({
      status: 403,
    });
  });
});
