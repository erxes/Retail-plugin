import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/permissions.ts';
import { fakeCore } from '#/test/core.ts';
import { balanceOf, type Client, clientAs, productIn, storeIn } from '#/test/member.ts';
import { depot } from '#/test/warehouse.ts';

fakeCore();

describe('taking orders', () => {
  it('answers an order sent again with its client key with the order it made', async () => {
    const orgId = 'org-client-key';
    const rep = clientAs(orgId);
    const other = clientAs(orgId, undefined, 'other-rep');
    const at = await depot(rep);
    const shop = await storeIn(rep, 'Хүслэн');

    const order = {
      kind: 'rep' as const,
      branchId: at.branchId,
      companyId: shop,
      lines: [{ productId: at.water, quantity: 24 }],
      clientKey: 'phone-1/order-7',
    };

    const first = await rep.orders.create(order);

    const again = await rep.orders.create({
      ...order,
      lines: [{ productId: at.flour, quantity: 1 }],
    });

    const theirs = await other.orders.create(order);

    expect(again.id).toBe(first.id);
    expect(again.lines).toMatchObject([{ productId: at.water, quantity: 24 }]);
    expect(first.clientKey).toBe('phone-1/order-7');
    expect(theirs.id).not.toBe(first.id);
    await expect(rep.orders.list({ companyId: shop })).resolves.toMatchObject({
      items: [{ id: theirs.id }, { id: first.id }],
    });
    await expect(rep.stock.reservations({})).resolves.toMatchObject({
      items: [{ quantity: 24 }, { quantity: 24 }],
    });
  });

  it('lists a company’s orders with its name, and gives each line its gate and product', async () => {
    const client = clientAs('org-order-lines');
    const at = await depot(client);
    const shop = await storeIn(client, 'Сэлэнгэ хүнс');
    const other = await storeIn(client, 'Нараа');
    const loose = await client.products.create({ code: 'salt', name: 'Давс', price: 120_000 });

    const order = await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: shop,
      lines: [
        { productId: at.water, quantity: 24 },
        { productId: loose.id, quantity: 2 },
      ],
    });

    await client.orders.create({
      kind: 'rep',
      branchId: at.branchId,
      companyId: other,
      lines: [{ productId: at.flour, quantity: 1 }],
    });

    await expect(client.orders.list({ companyId: shop })).resolves.toMatchObject({
      items: [{ id: order.id, companyName: 'Сэлэнгэ хүнс' }],
      nextCursor: null,
    });
    await expect(client.orders.get({ id: order.id })).resolves.toMatchObject({
      companyName: 'Сэлэнгэ хүнс',
      lines: [
        {
          productId: at.water,
          gateBranchId: at.gate,
          code: 'water',
          name: 'Цэвэр ус 0.5л',
          unit: 'pcs',
          packSize: 12,
          weightGrams: 500,
          requestedQuantity: 24,
        },
        {
          productId: loose.id,
          gateBranchId: at.branchId,
          code: 'salt',
          packSize: null,
          weightGrams: null,
        },
      ],
    });
  });

  it('sells alcohol only to a store licensed for it', async () => {
    const client = clientAs('org-alcohol');
    const at = await depot(client);
    const plain = await storeIn(client, 'Од');
    const licensed = await storeIn(client, 'Номин');

    const vodka = await client.products.create({
      code: 'vodka',
      name: 'Архи 0.5л',
      price: 2_500_000,
      alcohol: true,
    });

    const stores = await client.b2bStores.list({});
    const nomin = stores.items.find((store) => store.companyId === licensed);

    await client.b2bStores.update({ id: nomin?.id ?? '', alcoholLicensed: true });

    const order = (companyId: string) =>
      client.orders.create({
        kind: 'rep',
        branchId: at.branchId,
        companyId,
        lines: [{ productId: vodka.id, quantity: 6 }],
      });

    await expect(order(plain)).rejects.toMatchObject({
      status: 400,
      message: 'Архи 0.5л is alcohol: only a licensed store buys it',
    });
    await expect(order(licensed)).resolves.toMatchObject({ status: 'draft' });
  });
});

const stocked = async (client: Client, productId: string, quantity: number, branchId = 'store') => {
  const draft = await client.stockDocuments.create({
    kind: 'receipt',
    branchId,
    lines: [{ productId, quantity, unitCost: 1000 }],
  });

  await client.stockDocuments.post({ id: draft.id });
};

const heldBy = async (client: Client, referenceId: string) =>
  (await client.stock.reservations({})).items.filter((row) => row.referenceId === referenceId);

describe('orders', () => {
  it('rings up a sale: prices, VAT, payment and the goods leave stock', async () => {
    const client = clientAs('org-checkout');
    const cola = await productIn(client, 'cola', 3000);
    const water = await productIn(client, 'water', 1550);

    await stocked(client, cola, 10);
    await stocked(client, water, 10);

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [
        { productId: cola, quantity: 2 },
        { productId: water, quantity: 3, discount: 150 },
      ],
      payment: { cashAmount: 5000, cardAmount: 5500 },
    });

    expect(sale).toMatchObject({
      status: 'delivered',
      subtotal: 10500,
      total: 10500,
      vat: 955,
      cashAmount: 5000,
      cardAmount: 5500,
    });
    expect(sale.paidAt).toBeInstanceOf(Date);
    expect(sale.deliveredAt).toEqual(sale.paidAt);
    expect(sale.lines).toMatchObject([
      { productId: cola, quantity: 2, unitPrice: 3000, discount: 0, amount: 6000, position: 0 },
      { productId: water, quantity: 3, unitPrice: 1550, discount: 150, amount: 4500, position: 1 },
    ]);
    await expect(balanceOf(client, cola, 'store')).resolves.toMatchObject({ quantity: 8 });
    await expect(balanceOf(client, water, 'store')).resolves.toMatchObject({ quantity: 7 });
    await expect(heldBy(client, sale.id)).resolves.toEqual([]);

    await expect(client.orders.cancel({ id: sale.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
      status: 409,
    });
  });

  it('refuses payments that do not come to the total', async () => {
    const client = clientAs('org-underpaid');
    const cola = await productIn(client, 'cola', 3000);

    await expect(
      client.orders.checkout({
        kind: 'pos',
        branchId: 'store',
        lines: [{ productId: cola, quantity: 1 }],
        payment: { cashAmount: 2000 },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(client.orders.list({})).resolves.toMatchObject({ items: [] });
  });

  it('holds a draft’s goods, frees them when it is deleted, and stops changes once paid', async () => {
    const client = clientAs('org-draft');
    const cola = await productIn(client, 'cola', 3000);

    await stocked(client, cola, 10);

    const draft = await client.orders.create({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 4 }],
    });

    expect(draft).toMatchObject({ status: 'draft', total: 12000 });
    await expect(heldBy(client, draft.id)).resolves.toMatchObject([
      { productId: cola, branchId: 'store', quantity: 4 },
    ]);
    await expect(balanceOf(client, cola, 'store')).resolves.toMatchObject({
      quantity: 10,
      reserved: 4,
    });

    const changed = await client.orders.update({
      id: draft.id,
      branchId: 'store',
      lines: [{ productId: cola, quantity: 6 }],
    });

    expect(changed).toMatchObject({ total: 18000 });
    await expect(heldBy(client, draft.id)).resolves.toMatchObject([{ quantity: 6 }]);

    await client.orders.remove({ id: draft.id });
    await expect(heldBy(client, draft.id)).resolves.toEqual([]);
    await expect(client.orders.get({ id: draft.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const paid = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 1 }],
      payment: { cashAmount: 3000 },
    });

    await expect(
      client.orders.update({
        id: paid.id,
        branchId: 'store',
        lines: [{ productId: cola, quantity: 2 }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_DRAFT', status: 409 });
    await expect(client.orders.remove({ id: paid.id })).rejects.toMatchObject({
      code: 'NOT_DRAFT',
    });
    await expect(client.orders.cancel({ id: paid.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
  });

  it('takes a paid order back: goods return and it cannot be taken back twice', async () => {
    const client = clientAs('org-return');
    const cola = await productIn(client, 'cola', 3000);

    await stocked(client, cola, 10);

    const sale = await client.orders.checkout({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 2 }],
      payment: { cashAmount: 6000 },
    });

    const back = await client.orders.return({ id: sale.id });

    expect(back.status).toBe('returned');
    expect(back.closedAt).toBeInstanceOf(Date);
    await expect(balanceOf(client, cola, 'store')).resolves.toMatchObject({ quantity: 10 });
    await expect(client.orders.return({ id: sale.id })).rejects.toMatchObject({
      code: 'WRONG_STATUS',
    });
  });

  it('lets only who manages prices set a line’s price', async () => {
    const owner = clientAs('org-price-set');
    const cashier = clientAs('org-price-set', [PERMISSIONS.orderView, PERMISSIONS.orderSell]);
    const cola = await productIn(owner, 'cola', 3000);

    const input = {
      kind: 'pos' as const,
      branchId: 'store',
      lines: [{ productId: cola, quantity: 1, unitPrice: 100 }],
    };

    await expect(cashier.orders.create(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(owner.orders.create(input)).resolves.toMatchObject({ total: 100 });
  });

  it('checks each procedure’s permission', async () => {
    const viewer = clientAs('org-perm', [PERMISSIONS.orderView]);
    const seller = clientAs('org-perm', [PERMISSIONS.orderView, PERMISSIONS.orderSell], 'seller');
    const owner = clientAs('org-perm');
    const cola = await productIn(owner, 'cola', 3000);

    const input = {
      kind: 'pos' as const,
      branchId: 'store',
      lines: [{ productId: cola, quantity: 1 }],
    };

    await expect(viewer.orders.create(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const draft = await owner.orders.create(input);
    const own = await seller.orders.create(input);

    await expect(seller.orders.cancel({ id: draft.id })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(seller.orders.cancel({ id: own.id })).resolves.toMatchObject({
      status: 'cancelled',
    });
    await expect(viewer.orders.get({ id: draft.id })).resolves.toMatchObject({ id: draft.id });
    await expect(clientAs('org-perm', []).orders.list({})).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('keeps each organisation’s orders to itself', async () => {
    const mine = clientAs('org-iso-a');
    const theirs = clientAs('org-iso-b');
    const cola = await productIn(mine, 'cola', 3000);

    const draft = await mine.orders.create({
      kind: 'pos',
      branchId: 'store',
      lines: [{ productId: cola, quantity: 1 }],
    });

    await expect(theirs.orders.get({ id: draft.id })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(theirs.orders.list({})).resolves.toMatchObject({ items: [] });
    await expect(theirs.orders.accept({ id: draft.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      theirs.orders.create({
        kind: 'pos',
        branchId: 'store',
        lines: [{ productId: cola, quantity: 1 }],
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
