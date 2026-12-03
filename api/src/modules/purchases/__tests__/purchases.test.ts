import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { balanceOf, type Client, clientAs } from '#/test/member.ts';

const sentOrder = async (client: Client) => {
  const draft = await client.purchaseOrders.create({
    supplierId: 'supplier',
    branchId: 'store',
    lines: [
      { productId: 'redbull', quantity: 100, unitCost: 2000 },
      { productId: 'decordi', quantity: 20, unitCost: 30000 },
    ],
  });

  return client.purchaseOrders.send({ id: draft.id });
};

describe('purchase orders', () => {
  it('numbers orders, keeps a draft editable and stops changes once it is sent', async () => {
    const client = clientAs('org-po-draft');

    const draft = await client.purchaseOrders.create({ supplierId: 's1', branchId: 'b1' });

    expect(draft).toMatchObject({ number: 'ХА-000001', status: 'draft', total: 0, lines: [] });
    await expect(client.purchaseOrders.send({ id: draft.id })).rejects.toMatchObject({
      code: 'EMPTY_ORDER',
      status: 400,
    });

    const changed = await client.purchaseOrders.update({
      id: draft.id,
      supplierId: 's2',
      branchId: 'b1',
      note: 'Red Bull, 12-р сар',
      lines: [{ productId: 'redbull', quantity: 10, unitCost: 2000 }],
    });

    expect(changed).toMatchObject({ supplierId: 's2', total: 20000, quantity: 10 });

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
            { match: 'all', rules: [{ path: 'subject.supplierId', op: 'in', value: ['s2'] }] },
          ],
        }),
      });

    await expect(column('ordered')).resolves.toMatchObject({ items: [{ id: draft.id }] });
    await expect(column('draft')).resolves.toMatchObject({ items: [] });
    await expect(
      client.purchaseOrders.update({ id: draft.id, supplierId: 's2', branchId: 'b1' }),
    ).rejects.toMatchObject({ code: 'NOT_DRAFT', status: 409 });
    await expect(client.purchaseOrders.remove({ id: draft.id })).rejects.toMatchObject({
      code: 'NOT_DRAFT',
    });
  });

  it('receives deliveries into stock at their landed cost until all of it has arrived', async () => {
    const client = clientAs('org-po-receive');
    const order = await sentOrder(client);

    const partly = await client.purchaseOrders.receive({
      id: order.id,
      extraCost: 70000,
      lines: [
        { productId: 'redbull', quantity: 50 },
        { productId: 'decordi', quantity: 20 },
      ],
    });

    expect(partly).toMatchObject({ status: 'ordered', quantity: 120, receivedQuantity: 70 });
    await expect(balanceOf(client, 'redbull', 'store')).resolves.toMatchObject({
      quantity: 50,
      value: 110000,
    });
    await expect(balanceOf(client, 'decordi', 'store')).resolves.toMatchObject({
      quantity: 20,
      value: 660000,
    });

    await expect(
      client.purchaseOrders.receive({
        id: order.id,
        lines: [{ productId: 'redbull', quantity: 60 }],
      }),
    ).rejects.toMatchObject({
      code: 'TOO_MANY',
      data: { excess: [{ productId: 'redbull', outstanding: 50, received: 60 }] },
    });

    const done = await client.purchaseOrders.receive({
      id: order.id,
      lines: [{ productId: 'redbull', quantity: 50 }],
    });

    expect(done.status).toBe('received');
    expect(done.deliveries.map((delivery) => delivery.number)).toEqual(['ОР-000001', 'ОР-000002']);
    await expect(balanceOf(client, 'redbull', 'store')).resolves.toMatchObject({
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
    const untouched = await sentOrder(client);
    const started = await sentOrder(client);

    await expect(client.purchaseOrders.cancel({ id: untouched.id })).resolves.toMatchObject({
      status: 'cancelled',
    });
    await expect(
      client.purchaseOrders.receive({
        id: untouched.id,
        lines: [{ productId: 'redbull', quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_ORDERED' });

    await client.purchaseOrders.receive({
      id: started.id,
      lines: [{ productId: 'redbull', quantity: 1 }],
    });
    await expect(client.purchaseOrders.cancel({ id: started.id })).rejects.toMatchObject({
      code: 'HAS_DELIVERIES',
    });
  });

  it('keeps organisations apart and refuses members without the permission', async () => {
    const order = await sentOrder(clientAs('org-po-own'));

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
        lines: [{ productId: 'redbull', quantity: 1 }],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(clientAs('org-po-own', []).purchaseOrders.list({})).rejects.toMatchObject({
      status: 403,
    });
  });
});
