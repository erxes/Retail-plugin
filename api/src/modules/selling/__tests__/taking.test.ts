import { describe, expect, it } from 'vite-plus/test';
import { fakeCore } from '#/test/core.ts';
import { clientAs, placeAt, storeIn } from '#/test/member.ts';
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
    await placeAt(client, 'store');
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
          gateId: at.gate,
          gateName: 'Хүнс',
          code: 'water',
          name: 'Цэвэр ус 0.5л',
          unit: 'pcs',
          packSize: 12,
          weightGrams: 500,
          requestedQuantity: 24,
        },
        {
          productId: loose.id,
          gateId: null,
          gateName: null,
          code: 'salt',
          packSize: null,
          weightGrams: null,
        },
      ],
    });
  });

  it('sells alcohol only to a store licensed for it', async () => {
    const client = clientAs('org-alcohol');
    await placeAt(client, 'store');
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
